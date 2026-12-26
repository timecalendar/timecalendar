/* oxlint-disable */
// @ts-nocheck
import { router } from "expo-router"

import { takeSpent } from "./spent"

// Proof only, never merged: how long a touch waits when records arrive from the sync, and
// when the student adds a task. Each line goes to the log, where speed.py reads it.

const pause = () => new Promise((done) => setTimeout(done, 1))

/** Until nothing took the thread for `quiet` ms. `blocks`: each time it was taken, in order. */
async function settle(start, quiet = 600) {
  quiet = globalThis.__quiet ?? quiet
  let last = performance.now()
  let busyUntil = start
  let longest = last - start
  const blocks = longest > 16 ? [longest] : []
  while (performance.now() - busyUntil < quiet) {
    await pause()
    const now = performance.now()
    const gap = now - last
    if (gap > 40) busyUntil = now
    if (gap > 16) blocks.push(gap)
    longest = Math.max(longest, gap)
    last = now
  }
  return { ready: busyUntil - start, longest, blocks }
}

const round = (value) =>
  JSON.parse(JSON.stringify(value), (_key, v) =>
    typeof v === "number" ? Math.round(v * 100) / 100 : v,
  )

let number = 0
/** Three lines: one of all would be too long for the log. */
function say(name, found) {
  number += 1
  const { spent, drawn } = takeSpent()
  for (const [kind, value] of Object.entries({ found, spent, drawn }))
    console.log(`PROOF ${JSON.stringify([number, name, kind, round(value)])}`)
}

async function measure(name, act = () => {}, quiet = undefined) {
  takeSpent()
  const start = performance.now()
  await act()
  const write = performance.now() - start
  say(name, { ...(await settle(start, quiet)), write })
}

/** What was put off, on its own: it starts 2 s after the arrival. */
const later = (name) => measure(`${name} later`, undefined, 2500)

const iso = (at) => new Date(at).toISOString()
const HOUR = 3_600_000
let turn = Date.now() % 1000

async function run() {
  await settle(performance.now(), 1500)
  const {
    calendarEvents,
    db,
    gte,
    personalEvents,
    syncStorage,
  } = require("@/db")
  if (db.select().from(personalEvents).all().length < 250) return

  const arrive = async (records) => {
    turn += 1
    const { revision } = await syncStorage.read([])
    const done = await syncStorage.apply(
      records.map(({ record, at }) => ({
        do: "put",
        kind: "personalEvent",
        record,
        fields: {
          title: `Rendez-vous ${turn}`,
          color: "#1E88E5",
          time: { startsAt: iso(at), endsAt: iso(at + HOUR) },
        },
      })),
      revision,
    )
    if (done !== "applied") throw new Error(done)
  }
  const inTheWeek = Array.from({ length: 10 }, (_, i) => ({
    record: `week-${i}`,
    at: Date.UTC(2026, 9, 12 + (i % 5), i < 5 ? 8 : 14),
  }))
  // The oldest events, of March: on no screen, and in no page that is ready beside one.
  const farAway = Array.from({ length: 10 }, (_, i) => ({
    record: `event-${i}`,
    at: Date.UTC(2026, 2, 1 + i, 8 + (i % 9)),
  }))
  const arrivals = async (place) => {
    for (let i = 0; i < 2; i++) {
      await measure(`${place} nothing`)
      for (const [name, records] of [
        ["ten", inTheWeek],
        ["far", farAway],
        ["one", inTheWeek.slice(0, 1)],
      ]) {
        await measure(`${place} ${name}`, () => arrive(records))
        if (place !== "calendar") await later(`${place} ${name}`)
      }
    }
  }

  await arrivals("home-alone")
  await measure("open calendar", () => router.navigate("/calendar"))
  await settle(performance.now(), 1000)
  await arrivals("calendar")
  await measure("open home", () => router.navigate("/"))
  await settle(performance.now(), 1000)
  await arrivals("home")

  // Calendar opened again: with nothing new, then just after an arrival, before the
  // quiet moment.
  for (let i = 0; i < 2; i++)
    for (const [name, records] of [
      ["nothing", undefined],
      ["ten", inTheWeek],
      ["far", farAway],
    ]) {
      if (records) await arrive(records)
      await settle(performance.now(), 300)
      await measure(`open after ${name}`, () => router.navigate("/calendar"))
      await later(`open after ${name}`)
      router.navigate("/")
      await settle(performance.now(), 1000)
    }

  // The press on Add: what the button of the sheet calls, on a class of this week.
  const { addTask } = require("@/features/event-checklists/data/repository")
  const [row] = db
    .select()
    .from(calendarEvents)
    .where(gte(calendarEvents.startsAt, "2026-10-15"))
    .orderBy(calendarEvents.startsAt)
    .limit(1)
    .all()
  const picked = {
    uid: row.uid.trim(),
    title: row.title,
    start: row.startsAt,
    location: row.location ?? undefined,
    calendarId: row.userCalendarId,
    allDay: row.allDay,
  }
  for (let i = 0; i < 2; i++) {
    await measure("add-task", () => void addTask(picked, `Exercice ${i}`))
    await later("add-task")
    router.push(`/task-add?eventUid=${encodeURIComponent(row.uid)}`)
    await settle(performance.now(), 1000)
    await measure("add-task-sheet", () => {
      addTask(picked, `Lecture ${i}`)
      router.back()
    })
    await later("add-task-sheet")
  }
  console.log("PROOF done")
}

run().catch((error) =>
  console.log(`PROOF failed ${String(error?.stack ?? error)}`),
)
