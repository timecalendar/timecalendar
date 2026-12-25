import "fake-indexeddb/auto"
import {
  type AnyChange,
  type AnyRecord,
  type Fields,
  SYNC_FORMAT,
  type SyncRequest,
  WEBSITE_SYNC_FORMAT,
} from "@timecalendar/client-core/sync"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { readBrowserStorage } from "@/modules/sync/testing/browserStorage"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import {
  newWorld,
  openJoined,
  type Page,
  personOf,
  world,
} from "../testing/accountBrowser"

// An event that repeats, written by a newer version on another device. The website has
// no place for the rule, for the name of a date nor for a mark: it keeps them, shows
// nothing of them, and gives them back when the server loses them.

const SERIES = "7a1f2c3d-0000-4000-8000-000000000001"
const DAY = "2027-01-18"
const DATE = { event: SERIES, day: DAY }
const CHANGED = getDerivedId("changedDate", SERIES, DAY)
const MARK = getDerivedId("dateMark", SERIES, DAY)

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
const mark: Fields = { date: DATE, hidden: true }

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
  const { calendar, subject, classMark, personalEvent, task, otherKinds } =
    await readTables()
  return byRecord(
    [calendar, subject, classMark, personalEvent, task, otherKinds].flatMap(
      (rows) => rows ?? [],
    ),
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
      kind: record === MARK ? "dateMark" : "personalEvent",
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
  expect([...formats]).toEqual([WEBSITE_SYNC_FORMAT])
  await newWorld()
  vi.restoreAllMocks()
})

it("keeps what it has no place for as it came, away from the screens", async () => {
  expect(await onWebsite()).toEqual(ALL)
  const { otherKinds } = await readTables()
  expect(otherKinds).toMatchObject([{ kind: "dateMark", record: MARK }])
  const { personalEvents } = page.workspace()
  expect(personalEvents.map(({ title }) => title).toSorted()).toEqual([
    "Basket",
    "Match",
  ])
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

it("changes a title without a word about the rule", async () => {
  const since = sent.length
  await page.actions.changePersonalEvent(SERIES, { title: "Handball" })
  await page.client.syncNow()
  expect(changesSince(since).map(({ set }) => set)).toEqual([
    { title: "Handball" },
  ])
  const all = { ...ALL, [SERIES]: { ...series, title: "Handball" } }
  expect(inAccount()).toEqual(all)
  expect(await onWebsite()).toEqual(all)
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
