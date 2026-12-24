/** @jest-environment ./jest/node-environment.js */

import { compareTasks } from "@timecalendar/client-core/tasks"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"

import {
  checklistItems,
  db,
  personalEvents,
  type StudentEdit,
  writeStudentEdits,
} from "./index"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

// The student deletes or moves some tasks of a list, which can have equal positions, and
// takes it back. For a longer run: SEQUENCES=10000 SEED=2.
const SEQUENCES = Number(process.env.SEQUENCES ?? 300)
const SEED = Number(process.env.SEED ?? 1)

function randomFrom(seed: number) {
  let state = seed
  const next = (below: number): number => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below
  }
  const shuffle = <T>(items: readonly T[]): T[] => {
    const left = [...items]
    return items.map(() => left.splice(next(left.length), 1)[0]!)
  }
  return { next, shuffle }
}

const EVENT = "event"
const listed = () =>
  db
    .select()
    .from(checklistItems)
    .orderBy(checklistItems.order)
    .all()
    .map(({ uuid }) => uuid)

const byPosition = () =>
  db
    .select()
    .from(checklistItems)
    .all()
    .map(({ uuid, position }) => ({ id: uuid, position: position! }))
    .sort(compareTasks)
    .map(({ id }) => id)

it("loses no task and gives back the order", async () => {
  const database = await migrateAppDatabase()
  const { next, shuffle } = randomFrom(SEED)
  const count = { undone: 0, changedSince: 0 }
  const failures = { lost: 0, orderNotRestored: 0, wrongOrder: 0 }

  const position = () => String.fromCharCode(97 + next(12))
  const add = (uuid: string) =>
    void writeStudentEdits([
      {
        do: "create",
        kind: "task",
        record: uuid,
        fields: {
          owner: { personalEvent: EVENT },
          text: uuid,
          position: position(),
        },
      },
    ])

  for (let sequence = 0; sequence < SEQUENCES; sequence++) {
    clearAppDatabase(database)
    db.insert(personalEvents)
      .values({
        uid: EVENT,
        title: "E",
        color: "#000000",
        startsAt: "2026-10-04T22:00:00.000Z",
        endsAt: "2026-10-04T23:00:00.000Z",
        exportedAt: "2026-10-04T22:00:00.000Z",
      })
      .run()
    const tasks = Array.from({ length: 2 + next(6) }, (_, index) => `t${index}`)
    for (const uuid of tasks) add(uuid)
    const before = listed()

    const chosen = shuffle(tasks).slice(0, 1 + next(tasks.length))
    const edits: StudentEdit[] =
      next(8) === 0
        ? [{ do: "delete", kind: "personalEvent", record: EVENT }]
        : chosen.map((record) =>
            next(3) === 0
              ? {
                  do: "change",
                  kind: "task",
                  record,
                  fields: { position: position() },
                }
              : { do: "delete", kind: "task", record },
          )
    const { undo } = writeStudentEdits(edits)

    const isChangedSince = next(2) === 0
    const expected = new Set(tasks)
    if (isChangedSince) {
      count.changedSince++
      add("new")
      expected.add("new")
    } else count.undone++
    writeStudentEdits(undo)

    const after = listed()
    if (after.length !== expected.size || after.some((id) => !expected.has(id)))
      failures.lost++
    if (!isChangedSince && after.join() !== before.join())
      failures.orderNotRestored++
    if (after.join() !== byPosition().join()) failures.wrongOrder++
  }

  if (process.env.SEQUENCES) console.log(JSON.stringify({ count, failures }))
  expect(failures).toEqual({ lost: 0, orderNotRestored: 0, wrongOrder: 0 })
}, 600_000)
