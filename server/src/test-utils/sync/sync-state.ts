import type { AccountIdentity } from "modules/account/identity/account-identity"
import { Account } from "modules/account/models/account.entity"
import { storedSizeOf } from "modules/sync/engine/sync-item"
import { SyncAccepted } from "modules/sync/models/sync-accepted.entity"
import { SyncRecord } from "modules/sync/models/sync-record.entity"
import type { ServerState, StoredField } from "test-utils/sync/sync-examples"
import type { DataSource, DeepPartial } from "typeorm"

/** What TestAccountTokens gives for this subject. */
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

/** Puts an account of an example, or of the model, in the database. */
export const writeState = async (
  { manager }: DataSource,
  { now, account, records, accepted }: ServerState,
  subject = "alice",
) => {
  const items = records.map(
    ({ kind, record, version, fields = {}, deleted, ...marker }) => ({
      accountId: account.id,
      kind,
      recordId: record,
      version,
      fields: mapValues(fields, ({ value }) => value),
      fieldVersions: mapValues(fields, ({ version: written, typed }) => ({
        version: written,
        typed: Date.parse(typed),
      })),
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
  { manager }: DataSource,
  accountId: string,
  now: Date,
): Promise<ServerState> => {
  const account = await manager.findOneByOrFail(Account, { id: accountId })
  const items = await manager.findBy(SyncRecord, { accountId })
  const accepted = await manager.findBy(SyncAccepted, { accountId })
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
    calendars: [],
    records: items
      .sort((a, b) => a.version - b.version)
      .map((item) => ({
        kind: item.kind,
        record: item.recordId,
        version: item.version,
        ...(item.deletedAt
          ? {
              deleted: true as const,
              ...(item.discarded && { discarded: item.discarded }),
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
