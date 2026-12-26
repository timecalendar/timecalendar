import type { SeriesRequest } from "@timecalendar/client-core/events"
import "fake-indexeddb/auto"
import {
  type AnyChange,
  type AnyRecord,
  type Fields,
  SYNC_FORMAT,
  type SyncRequest,
} from "@timecalendar/client-core/sync"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { Dexie } from "dexie"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import {
  datesInRange,
  splitEvents,
} from "@/modules/calendar/business/eventDates"
import { DATABASE_NAME } from "@/modules/calendar/store/localDatabase"
import {
  ACCOUNT_TABLES_1,
  LOCAL_TABLES,
  openOlder,
  putOlder,
} from "@/modules/calendar/testing/olderDatabase"
import { readBrowserStorage } from "@/modules/sync/testing/browserStorage"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import {
  newWorld,
  openJoined,
  openPage,
  type Page,
  personOf,
  world,
} from "../testing/accountBrowser"

// An event that repeats, written on another device. The website shows its dates, changes
// them, and gives everything back when the server loses it.

const SERIES = "7a1f2c3d-0000-4000-8000-000000000001"
const DAY = "2027-01-18"
const REMOVED = "2027-01-25"
const DATE = { event: SERIES, day: DAY }
const CHANGED = getDerivedId("changedDate", SERIES, DAY)
const MARK = getDerivedId("dateMark", SERIES, REMOVED)

const on = (day: string) => ({
  startsAt: `${day}T08:00:00Z`,
  endsAt: `${day}T10:00:00Z`,
})
const RULE = {
  from: "2027-01-11",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}
const series: Fields = {
  title: "Basket",
  color: "#112233",
  time: on("2027-01-11"),
  repeat: RULE,
}
const changed: Fields = {
  title: "Match",
  color: "#112233",
  time: on(DAY),
  partOf: DATE,
}
const mark: Fields = { date: { event: SERIES, day: REMOVED }, hidden: true }

/** All that the account has, by record. */
const ALL = { [SERIES]: series, [CHANGED]: changed, [MARK]: mark }

const byRecord = (records: readonly AnyRecord[]) =>
  Object.fromEntries(records.map(({ record, fields }) => [record, fields]))
const inAccount = () => byRecord(world.model.read(personOf("A")))

/** The tables of this browser for the account, by name. */
async function readTables() {
  const { databases } = JSON.parse(await readBrowserStorage()) as {
    databases: [string, number, [string, AnyRecord[]][]][]
  }
  const found = databases
    .map(([, , tables]) => Object.fromEntries(tables))
    .find((tables) => "otherKinds" in tables)
  if (!found) throw new Error("No database of an account")
  return found
}
async function onWebsite() {
  const { personalEvent = [], dateMark = [], ...others } = await readTables()
  for (const kind of ["calendar", "subject", "classMark", "task", "otherKinds"])
    expect(others[kind]).toEqual([])
  return byRecord([...personalEvent, ...dateMark])
}

/** The titles on the timetable, by day, over five weeks. */
function onScreen() {
  const { personalEvents: rows, dateMarks: marks } = page.workspace()
  const { once, series } = splitEvents({ rows, marks }, "")
  const range = { start: new Date(2027, 0, 11), end: new Date(2027, 1, 15) }
  return datesInRange({ once, series, tasksOf: () => [] }, range).map(
    ({ start, title }) => `${start.slice(0, 10)} ${title}`,
  )
}

/** What the website sent, and not the other device. */
let sent: SyncRequest<AnyChange>[]
const changesSince = (since: number) =>
  sent.slice(since).flatMap(({ changes }) => changes)

/** Another device of the student, with a version that shows events that repeat. */
function writeElsewhere(records: Readonly<Record<string, Fields>>) {
  const person = personOf("A")
  const { answer } = world.model.readAccount(person) as {
    answer: { account: { id: string } }
  }
  const { epoch, position } = world.model.getCourse(person)!
  const at = new Date().toISOString()
  const said = world.model.sync(person, {
    account: answer.account.id,
    epoch,
    position,
    sentAt: at,
    format: SYNC_FORMAT,
    changes: Object.entries(records).map(([record, set]) => ({
      id: crypto.randomUUID(),
      kind: "title" in set ? "personalEvent" : "dateMark",
      record,
      at,
      seen: position,
      set,
    })),
  })
  expect(said).toMatchObject({
    answer: { results: Object.keys(records).map(() => ({ status: "ok" })) },
  })
}

/** The databases as the version before leaves them: a mark is in `otherKinds`. */
async function goBackOneVersion() {
  const { databases } = JSON.parse(await readBrowserStorage()) as {
    databases: [string, number, [string, object[]][]][]
  }
  for (const [name, , tables] of databases) {
    await Dexie.delete(name)
    const isLocal = name === DATABASE_NAME
    const rows = Object.fromEntries(tables)
    const { dateMarks: _, dateMark = [], otherKinds = [], ...others } = rows
    const memory = others.state?.find(
      (row) => "key" in row && row.key === "memory",
    ) as { value: { format: number } } | undefined
    if (memory) memory.value.format = 1
    const before = isLocal
      ? await openOlder(name, 20, LOCAL_TABLES)
      : await openOlder(name, 10, ACCOUNT_TABLES_1)
    await putOlder(before, {
      ...others,
      ...(!isLocal && { otherKinds: [...otherKinds, ...dateMark] }),
    })
    before.close()
  }
}

let page: Page

vi.setConfig({ testTimeout: 15_000 })
beforeEach(async () => {
  installBrowserLocks()
  await newWorld()
  page = await openJoined("A")
  world.model.backUp()
  writeElsewhere(ALL)
  sent = []
  const { sync } = world.model
  vi.spyOn(world.model, "sync").mockImplementation((person, request) => {
    sent.push(request)
    return sync(person, request)
  })
  await page.client.syncNow()
})
afterEach(async () => {
  // The number of the website, whatever the highest one of the contract is.
  const formats = new Set(sent.map(({ format }) => format))
  expect([...formats]).toEqual([SYNC_FORMAT])
  await newWorld()
  vi.restoreAllMocks()
})

const SHOWN = [
  "2027-01-11 Basket",
  "2027-01-18 Match",
  "2027-02-01 Basket",
  "2027-02-08 Basket",
]

it("shows every date, but the one that the student removed", async () => {
  expect(await onWebsite()).toEqual(ALL)
  expect(onScreen()).toEqual(SHOWN)
})

it("hides a date when its mark comes alone", async () => {
  const day = "2027-02-01"
  const record = getDerivedId("dateMark", SERIES, day)
  writeElsewhere({ [record]: { date: { event: SERIES, day }, hidden: true } })
  await page.client.syncNow()
  expect(onScreen()).toEqual(SHOWN.filter((shown) => !shown.startsWith(day)))
  // The student takes the removal back.
  writeElsewhere({ [record]: { hidden: false } })
  await page.client.syncNow()
  expect(onScreen()).toEqual(SHOWN)
})

it("finds no difference when it downloads the account again, and says nothing", async () => {
  world.model.backUp()
  world.model.restore(0)
  const since = sent.length
  await page.client.syncNow()
  // It did read everything again, and not only the news.
  expect(sent.slice(since).some(({ position }) => position === 0)).toBe(true)
  expect(changesSince(since)).toEqual([])
  expect((await readTables()).queue).toEqual([])
  expect(await onWebsite()).toEqual(ALL)
})

it("shows without a network what the version before left, then sends what waits", async () => {
  // The backup of the server is from before the series, and the website is closed before
  // it can give it back.
  world.model.restore(0)
  world.losesEdits = true
  await page.client.syncNow()
  await page.client.syncNow()
  await page.close()
  await goBackOneVersion()
  world.losesEdits = false
  world.refuse = () => ({ status: "none", isOffline: true })

  page = await openPage()
  expect(onScreen()).toEqual(SHOWN)
  const { otherKinds, dateMark, queue } = await readTables()
  expect(otherKinds).toEqual([])
  expect(dateMark).toMatchObject([{ record: MARK, fields: mark }])
  expect(queue?.map(({ record }) => record).toSorted()).toEqual(
    Object.keys(ALL).toSorted(),
  )
  expect(inAccount()).toEqual({})

  world.refuse = () => null
  await page.client.syncNow()
  expect(inAccount()).toEqual(ALL)
  expect(onScreen()).toEqual(SHOWN)
  expect((await readTables()).queue).toEqual([])
})

it("refuses to change or to delete one date for the whole series", async () => {
  const since = sent.length
  const reported = vi.spyOn(console, "error").mockReturnValue()
  for (const id of [SERIES, CHANGED]) {
    const changes = { title: "Handball" }
    expect(await page.actions.changePersonalEvent(id, changes)).toBeNull()
    expect(await page.actions.removePersonalEvent(id)).toBeNull()
  }
  expect(reported).toHaveBeenCalled()
  await page.client.syncNow()
  expect(changesSince(since)).toEqual([])
  expect(await onWebsite()).toEqual(ALL)
})

it("deletes the following dates for the other devices, and brings them back", async () => {
  const request: SeriesRequest = {
    event: SERIES,
    isOnce: false,
    shownAt: new Date("2027-02-01T08:00:00Z"),
    name: { event: SERIES, day: "2027-02-01" },
    edit: { do: "delete" },
  }
  const asked = await page.actions.askSeries(request)
  const saved = await page.actions.editSeries(
    request,
    asked!.value!,
    "following",
  )
  if (saved?.status !== "saved") throw new Error("Not saved")
  await page.client.syncNow()
  expect(onScreen()).toEqual(SHOWN.slice(0, 2))
  expect(inAccount()).toEqual({
    ...ALL,
    [SERIES]: { ...series, repeat: { ...RULE, until: "2027-01-31" } },
  })
  await saved.undo()
  await page.client.syncNow()
  expect(onScreen()).toEqual(SHOWN)
  expect(inAccount()).toEqual(ALL)
})

it("gives the whole series and its marks back to a server that lost them", async () => {
  // The backup is from before the series.
  world.model.restore(0)
  expect(inAccount()).toEqual({})
  const since = sent.length
  await page.client.syncNow()
  expect(inAccount()).toEqual(ALL)
  // As repairs: they never replace what another device typed meanwhile.
  expect(changesSince(since).every(({ at }) => at === null)).toBe(true)
  expect(await onWebsite()).toEqual(ALL)
})

it("does not undo an edit on every date, once another device made the event repeat", async () => {
  const id = "7a1f2c3d-0000-4000-8000-000000000002"
  const alone: Fields = {
    title: "Ballet",
    color: "#112233",
    time: series.time!,
  }
  writeElsewhere({ [id]: alone })
  await page.client.syncNow()
  const saved = await page.actions.changePersonalEvent(id, { title: "Danse" })
  await page.client.syncNow()
  writeElsewhere({ [id]: { title: "Danse", repeat: RULE } })
  await page.client.syncNow()

  const since = sent.length
  const reported = vi.spyOn(console, "error").mockReturnValue()
  await saved!.undo()
  reported.mockRestore()
  await page.client.syncNow()
  expect(changesSince(since)).toEqual([])
  expect(inAccount()[id]).toMatchObject({ title: "Danse", repeat: RULE })
  expect(page.workspace().failure).toEqual({ reason: "undoRefused" })
})
