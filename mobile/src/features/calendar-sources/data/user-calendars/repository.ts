import {
  type CalendarOnServer,
  db,
  type DeviceWrite,
  eq,
  isNull,
  newId,
  type StudentEdit,
  syncState,
  type Transaction,
  userCalendars,
  writeDeviceData,
  writeStudentEdits,
} from "@/db"
import { saveReplacedCalendar } from "@/features/event-checklists/data/replaced-calendars"
import { recordUnknownError } from "@/firebase"

import {
  forgetRefreshProblem,
  hasRecentClasses,
  hasRefreshProblem,
} from "./refresh-problems"
import { calendarOnServer, rowToCalendar, type UserCalendar } from "./types"

// Async CRUD over the @/db seam — a module of functions, no class (R-2,
// mirroring personal-events/data/repository.ts). Imports {db}, the table, and
// `eq` from @/db only; never drizzle-orm/expo-sqlite directly (lint-enforced).
// The pure mappers convert at the row↔domain boundary.
//
// The screens name a calendar by the id of the server's calendar. An edit names it
// by its subscription, which stays the same when the server replaces the calendar.

export const readUserCalendars = (): UserCalendar[] =>
  db.select().from(userCalendars).all().map(rowToCalendar)

export async function findAll(): Promise<UserCalendar[]> {
  return readUserCalendars()
}

export async function getById(id: string): Promise<UserCalendar | undefined> {
  const rows = await db
    .select()
    .from(userCalendars)
    .where(eq(userCalendars.id, id))
  const row = rows[0]
  return row ? rowToCalendar(row) : undefined
}

// Resolve a held calendar by its irreplaceable subscription token — the dedupe
// lookup before persisting an add (and the token→calendar read a later ship uses).
export async function getByToken(
  token: string,
): Promise<UserCalendar | undefined> {
  const rows = await db
    .select()
    .from(userCalendars)
    .where(eq(userCalendars.token, token))
  const row = rows[0]
  return row ? rowToCalendar(row) : undefined
}

const describe = (
  calendarId: string,
  facts: Omit<
    Extract<DeviceWrite, { do: "describeCalendar" }>,
    "calendarId" | "do"
  >,
): DeviceWrite => ({ do: "describeCalendar", calendarId, ...facts })

/**
 * Gives a subscription to the calendars that have none: those of an older version,
 * and those it adds when the student goes back to it.
 */
export function saveSubscriptions(tx: Transaction): void {
  const rows = tx
    .select({ id: userCalendars.id })
    .from(userCalendars)
    .where(isNull(userCalendars.subscriptionId))
    .all()
  if (rows.length === 0) return
  writeDeviceData(
    rows.map(({ id }) => describe(id, { subscriptionId: newId() })),
    { tx },
  )
}

/** A failure does not stop the app: an edit gives its calendar what it lacks. */
export function saveSubscriptionsAtStart(): void {
  try {
    db.transaction(saveSubscriptions)
  } catch (error) {
    recordUnknownError(error, "user-calendars/save-subscriptions")
  }
}

type CalendarRow = typeof userCalendars.$inferSelect

/** One edit of the student. A calendar that is gone changes nothing. */
function edit(
  id: string,
  toEdit: (subscription: string) => StudentEdit,
  toFacts?: (row: CalendarRow) => Partial<CalendarOnServer> | undefined,
): void {
  db.transaction((tx) => {
    const row = tx
      .select()
      .from(userCalendars)
      .where(eq(userCalendars.id, id))
      .get()
    if (!row) return
    const facts = toFacts?.(row)
    const subscriptionId = row.subscriptionId ?? newId()
    if (row.subscriptionId === null || facts)
      writeDeviceData(
        [describe(id, { subscriptionId, ...(facts && { calendar: facts }) })],
        { tx },
      )
    writeStudentEdits([toEdit(subscriptionId)], { tx })
  })
}

/**
 * The names belong to the student while the phone holds the data of an account, also
 * after signing out. Without one, a rename changes the name on the server, and everyone
 * reads it there.
 */
export const hasOwnNames = (tx: Pick<Transaction, "select"> = db): boolean =>
  Boolean(tx.select({ memory: syncState.memory }).from(syncState).get()?.memory)

/**
 * Whether the name of this calendar is the student's. It still is when the phone forgot
 * the account that held it. Without an account both names are always written together,
 * so two different ones say it. A version before `serverName` had the shared name only.
 */
const isOwnName = (
  row: Pick<CalendarRow, "name" | "serverName" | "token">,
  holdsAccount: boolean,
): boolean => {
  if (holdsAccount) return true
  // Without a token it came from an account, and never from the server.
  if (row.serverName === null) return row.token === ""
  return row.name !== row.serverName
}

/**
 * Adds a calendar. One that is already here is shown again, as the server has it, but
 * a name that belongs to the student stays. `ownName`: the one they just typed, when
 * the server did not get it.
 */
export async function upsert(
  calendar: UserCalendar,
  ownName?: string,
): Promise<void> {
  db.transaction((tx) => addCalendar(tx, calendar, ownName))
}

function addCalendar(
  tx: Transaction,
  calendar: UserCalendar,
  ownName = calendar.name,
): void {
  const present = tx
    .select()
    .from(userCalendars)
    .where(eq(userCalendars.id, calendar.id))
    .get()
  const name =
    present && isOwnName(present, hasOwnNames(tx)) ? present.name : ownName
  writeStudentEdits(
    [
      {
        do: "create",
        kind: "calendar",
        record: newId(),
        fields: { name, visible: calendar.visible },
        calendar: calendarOnServer(calendar),
      },
    ],
    { tx },
  )
}

/**
 * Whether the server has it and can refresh it, or it was added again already. A refresh
 * can say nothing of a dead link, so its date must be recent too.
 */
const isAvailable = (
  row:
    | Pick<CalendarRow, "id" | "unavailableSince" | "lastUpdatedAt">
    | undefined,
): boolean =>
  row?.unavailableSince === null &&
  !hasRefreshProblem(row.id) &&
  hasRecentClasses(new Date(row.lastUpdatedAt))

/** Read before the import: then the server does not make a calendar for nothing. */
export async function isAvailableAgain(
  subscriptionId: string,
): Promise<boolean> {
  return db.transaction((tx) =>
    isAvailable(readSubscription(tx, subscriptionId)),
  )
}

/**
 * The name to send when the student imports the link of this calendar again: everyone
 * who has the calendar reads it. So never the name that belongs to the student, only
 * the last one the server had, and an empty one when that one is not known. Nothing
 * when the calendar is gone from this phone.
 */
export async function nameToShare(
  subscriptionId: string,
): Promise<string | undefined> {
  return db.transaction((tx) => {
    const row = readSubscription(tx, subscriptionId)
    if (!row) return undefined
    if (row.serverName !== null) return row.serverName
    return isOwnName(row, hasOwnNames(tx)) ? "" : row.name
  })
}

const readSubscription = (tx: Transaction, subscriptionId: string) =>
  tx
    .select()
    .from(userCalendars)
    .where(eq(userCalendars.subscriptionId, subscriptionId))
    .get()

/**
 * Puts a calendar that was imported again in the place of the one the server no longer
 * has, or can no longer refresh. The subscription, its colour and the student's own name
 * stay, and the old classes too until the new ones come. It is added as a new one when
 * the student removed the first one meanwhile. A calendar that works again (the server
 * has it and its link gives classes, or it was added again already) is never replaced:
 * the answer is "availableAgain".
 */
export async function addAgain(
  subscriptionId: string,
  calendar: UserCalendar,
  ownName?: string,
): Promise<"added" | "availableAgain"> {
  return db.transaction((tx) => {
    const missing = readSubscription(tx, subscriptionId)
    if (isAvailable(missing)) return "availableAgain"
    const holder = tx
      .select({ subscriptionId: userCalendars.subscriptionId })
      .from(userCalendars)
      .where(eq(userCalendars.id, calendar.id))
      .get()
    // Another calendar of this phone already has this link: it stays as it is.
    if (!missing || (holder && holder.subscriptionId !== subscriptionId)) {
      addCalendar(tx, calendar, ownName)
      return "added"
    }
    writeStudentEdits(
      [
        {
          do: "create",
          kind: "calendar",
          record: subscriptionId,
          fields: { name: missing.name, visible: true },
          calendar: calendarOnServer(calendar),
        },
      ],
      { tx },
    )
    // The server can answer another name than the one it was sent.
    if (!isOwnName(missing, hasOwnNames(tx)))
      writeDeviceData([describe(calendar.id, { name: calendar.name })], { tx })
    forgetRefreshProblem(missing.id)
    saveReplacedCalendar(missing.id, calendar.id)
    return "added"
  })
}

/** Its synced classes go with it: left behind, they would still open. */
export async function remove(id: string): Promise<void> {
  edit(id, (record) => ({ do: "delete", kind: "calendar", record }))
}

export async function setVisible(id: string, visible: boolean): Promise<void> {
  edit(id, (record) => ({
    do: "change",
    kind: "calendar",
    record,
    fields: { visible },
  }))
}

/** The student's own name. The one everybody reads on the server stays. */
export async function setOwnName(id: string, name: string): Promise<void> {
  edit(
    id,
    (record) => ({ do: "change", kind: "calendar", record, fields: { name } }),
    // The shared name of an older version, kept before the own one takes its place.
    (row) =>
      row.serverName === null && row.token !== ""
        ? { name: row.name }
        : undefined,
  )
}

/** The name the student gave, as the server answered it. */
export async function updateName(id: string, name: string): Promise<void> {
  edit(
    id,
    (record) => ({ do: "change", kind: "calendar", record, fields: { name } }),
    () => ({ name }),
  )
}

/**
 * The names a refresh brings, and the dates of the classes, all or none. Nobody typed
 * them here, and nothing else is written: a hidden calendar stays hidden. A name that belongs to the student stays:
 * then only what the server says is kept beside it. With `subscriptionId`, a calendar
 * that was removed and added again during the refresh keeps its new name.
 */
export async function updateNames(
  names: readonly {
    id: string
    name: string
    /** When the server last read the classes of this calendar at the school. */
    lastUpdatedAt?: string | undefined
    subscriptionId?: string | undefined
  }[],
): Promise<void> {
  if (names.length === 0) return
  db.transaction((tx) => {
    const holdsAccount = hasOwnNames(tx)
    const known = new Map(
      tx
        .select()
        .from(userCalendars)
        .all()
        .map((row) => [row.id, row]),
    )
    const news = names.flatMap(
      ({ id, name, lastUpdatedAt, subscriptionId }) => {
        const row = known.get(id)
        if (!row) return []
        if (
          subscriptionId !== undefined &&
          row.subscriptionId !== subscriptionId
        )
          return []
        const isOwn = isOwnName(row, holdsAccount)
        // Their own name differs from the server's at every refresh: that is no news.
        const isNameNew =
          row.serverName !== name || (!isOwn && row.name !== name)
        const isDateNew =
          lastUpdatedAt !== undefined && lastUpdatedAt !== row.lastUpdatedAt
        if (!isNameNew && !isDateNew) return []
        return [
          describe(id, {
            ...(isNameNew && !isOwn && { name }),
            calendar: {
              ...(isNameNew && { name }),
              ...(isDateNew && { lastUpdatedAt }),
            },
          }),
        ]
      },
    )
    if (news.length > 0) writeDeviceData(news, { tx })
  })
}
