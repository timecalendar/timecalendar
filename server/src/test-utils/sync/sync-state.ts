import type { AccountIdentity } from "modules/account/identity/account-identity"
import { Account } from "modules/account/models/account.entity"
import type { CalendarCustomData } from "modules/calendar-sync/models/calendar-custom-data"
import { Calendar } from "modules/calendar/models/calendar.entity"
import { schoolFactory } from "modules/school/factories/school.factory"
import { School } from "modules/school/models/school.entity"
import { addressKeyOf } from "modules/sync/calendars/address-key"
import { AccountCalendar } from "modules/sync/calendars/models/account-calendar.entity"
import {
  discardedVersionsOf,
  storedSizeOf,
} from "modules/sync/engine/sync-item"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import type {
  ServerState,
  StoredCalendar,
  StoredField,
  StoredRecord,
} from "test-utils/sync/sync-examples"
import { type DataSource, type DeepPartial, IsNull } from "typeorm"

/** What a test token says for this subject. */
export const personOf = (subject: string): AccountIdentity => ({
  issuer: "https://login.example.test/realms/timecalendar",
  subject,
  sessionId: "session",
  authorizedParty: "timecalendar-mobile",
})

const mapValues = <From, To>(
  object: Record<string, From>,
  change: (value: From, name: string) => To,
): Record<string, To> =>
  Object.fromEntries(
    Object.entries(object).map(([name, value]) => [name, change(value, name)]),
  )

/** Calendars that anybody may have. */
export const writeCalendars = async (
  { manager }: DataSource,
  calendars: readonly StoredCalendar[],
) => {
  const schools = new Map(
    calendars.flatMap(({ calendar: { schoolId, schoolName } }) =>
      schoolId === null
        ? []
        : [[schoolId, schoolFactory().build({ name: schoolName! })]],
    ),
  )
  await manager.save(
    School,
    [...schools].map(([id, school]) => Object.assign({}, school, { id })),
  )
  await manager.save(
    Calendar,
    calendars.map(({ address, customData, calendar }) => ({
      id: calendar.id,
      token: calendar.token,
      name: calendar.name,
      url: address,
      customData: customData as CalendarCustomData | null,
      ...(calendar.schoolId === null
        ? { schoolName: calendar.schoolName }
        : { school: { id: calendar.schoolId } }),
      lastUpdatedAt: new Date(calendar.lastUpdatedAt),
      createdAt: new Date(calendar.createdAt),
    })),
  )
}

/** The calendars of the server, as the model reads them. */
const readCalendars = async ({
  manager,
}: DataSource): Promise<StoredCalendar[]> => {
  const calendars = await manager.find(Calendar, {
    relations: { school: true },
  })
  return calendars.map((calendar) => ({
    address: calendar.url,
    customData: calendar.customData as Record<string, unknown> | null,
    calendar: {
      id: calendar.id,
      token: calendar.token,
      name: calendar.name,
      schoolName: calendar.school?.name ?? calendar.schoolName,
      schoolId: calendar.school?.id ?? null,
      lastUpdatedAt: calendar.lastUpdatedAt.toISOString(),
      createdAt: calendar.createdAt.toISOString(),
    },
  }))
}

const linksOf = (
  accountId: string,
  records: readonly StoredRecord[],
  calendars: readonly StoredCalendar[],
) =>
  records.flatMap((record) => {
    const known = calendars.find(
      ({ calendar }) => calendar.id === record.calendar,
    )
    if (!known) return []
    const { address: url, customData, calendar } = known
    const source = { url, customData, schoolId: calendar.schoolId }
    return {
      accountId,
      subscriptionId: record.record,
      calendarId: calendar.id,
      addressKey: addressKeyOf(accountId, source),
    }
  })

/** Puts an account of an example, or of the model, in the database. */
export const writeState = async (
  dataSource: DataSource,
  { now, account, calendars, records, accepted }: ServerState,
  subject = "alice",
) => {
  const { manager } = dataSource
  const items = records.map(
    ({ kind, record, version, fields = {}, deleted, ...marker }) => ({
      accountId: account.id,
      kind,
      recordId: record,
      version,
      fields: mapValues(fields, ({ value }) => value),
      fieldVersions: {
        ...mapValues(fields, ({ version: written, typed }) => ({
          version: written,
          typed: Date.parse(typed),
        })),
        ...mapValues(marker.discardedVersions ?? {}, (written) => ({
          version: written,
          typed: 0,
        })),
      },
      deletedAt: deleted ? new Date(now) : null,
      mergedInto: marker.mergedInto ?? null,
      discarded: marker.discarded ?? null,
    }),
  )
  const { issuer } = personOf(subject)
  await manager.insert(Account, {
    ...account,
    issuer,
    subject,
    liveRecords: items.filter((item) => !item.deletedAt).length,
    totalRecords: items.length,
    storedBytes: items.reduce((size, item) => size + storedSizeOf(item), 0),
  })
  // `create` keeps an empty jsonb, which `insert` types refuse.
  await manager.save(
    SyncRecord,
    manager.create(SyncRecord, items as DeepPartial<SyncRecord>[]),
  )
  await writeCalendars(dataSource, calendars)
  await manager.save(AccountCalendar, linksOf(account.id, records, calendars))
  await manager.save(
    SyncAccepted,
    manager.create(
      SyncAccepted,
      accepted.map(({ result, written }) => ({
        accountId: account.id,
        changeId: result.id,
        result,
        kind: written?.kind ?? null,
        recordId: written?.record ?? null,
        written: written?.versions ?? {},
      })),
    ),
  )
}

/** The account as the model reads it. Its counters are checked on the way. */
export const readState = async (
  dataSource: DataSource,
  accountId: string,
  now: Date,
): Promise<ServerState> => {
  const { manager } = dataSource
  const account = await manager.findOneByOrFail(Account, { id: accountId })
  const items = await manager.findBy(SyncRecord, { accountId })
  const accepted = await manager.findBy(SyncAccepted, { accountId })
  const links = await manager.findBy(AccountCalendar, {
    accountId,
    deletedAt: IsNull(),
  })
  const calendarOf = new Map(
    links.map(({ subscriptionId, calendarId }) => [subscriptionId, calendarId]),
  )
  // A link never outlives its subscription.
  expect(
    items.filter((item) => !item.deletedAt).map((i) => i.recordId),
  ).toEqual(expect.arrayContaining([...calendarOf.keys()]))
  expect(account).toMatchObject({
    liveRecords: items.filter((item) => !item.deletedAt).length,
    totalRecords: items.length,
    storedBytes: items.reduce((size, item) => size + storedSizeOf(item), 0),
    version: Math.max(0, ...items.map((item) => item.version)),
  })
  const { id, epoch, version, restores } = account
  return {
    now: now.toISOString(),
    account: { id, epoch, version, restores },
    calendars: await readCalendars(dataSource),
    records: items
      .sort((a, b) => a.version - b.version)
      .map((item) => ({
        kind: item.kind,
        record: item.recordId,
        version: item.version,
        ...(item.deletedAt
          ? {
              deleted: true as const,
              ...(item.discarded && {
                discarded: item.discarded,
                discardedVersions: discardedVersionsOf(item),
              }),
              ...(item.mergedInto !== null && { mergedInto: item.mergedInto }),
            }
          : {
              fields: mapValues(item.fields, (value, name): StoredField => {
                const { version: written, typed } = item.fieldVersions[name]
                return {
                  value,
                  version: written,
                  typed: new Date(typed).toISOString(),
                }
              }),
              ...(item.kind === "calendar" && {
                calendar: calendarOf.get(item.recordId) ?? null,
              }),
            }),
      })),
    accepted: accepted.map(({ changeId, result, kind, recordId, written }) => ({
      result: { ...result, id: changeId },
      written:
        kind !== null && recordId !== null
          ? { kind, record: recordId, versions: written }
          : null,
    })),
  }
}

export type TestAccount = { id: string; epoch: string; subject: string }

/** An account that a student just started: nothing in it. */
export const createAccount = async (
  { manager }: DataSource,
  subject = "alice",
): Promise<TestAccount> => {
  const { issuer } = personOf(subject)
  const { id, epoch } = await manager.save(
    Account,
    manager.create(Account, { issuer, subject }),
  )
  return { id, epoch, subject }
}

/** A request that a device sends now. */
export const requestOf = (
  { id, epoch }: TestAccount,
  changes: unknown[] = [],
  position = 0,
) => ({
  account: id,
  epoch,
  position,
  sentAt: new Date().toISOString(),
  format: 1,
  changes,
})

/** A change typed now that adds the calendar of this token. */
export const calendarChange = (
  id: string,
  record: string,
  link: string,
  set: Record<string, unknown> = {},
) => ({
  id,
  kind: "calendar",
  record,
  at: new Date().toISOString(),
  seen: 0,
  link,
  set: { name: "Mon L3", visible: true, ...set },
})

/** A change typed now that creates or edits an event. */
export const eventChange = (
  id: string,
  record: string,
  set: Record<string, unknown> = {},
) => ({
  id,
  kind: "personalEvent",
  record,
  at: new Date().toISOString(),
  seen: 0,
  set: {
    title: "Dentiste",
    color: "#2F6FED",
    time: { startsAt: "2026-10-20T13:00:00Z", endsAt: "2026-10-20T14:00:00Z" },
    ...set,
  },
})
