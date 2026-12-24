/** @jest-environment ./jest/node-environment.js */

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"

import {
  checklistItems,
  db,
  eq,
  personalEvents,
  type StudentEdit,
  writeStudentEdits,
} from "./index"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

// An older version moves the tasks of a list, the student then deletes or moves
// some, and takes it back. For a longer run: SEQUENCES=10000 SEED=2.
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

it("loses no task and gives back the order", async () => {
  const database = await migrateAppDatabase()
  const { next, shuffle } = randomFrom(SEED)
  const count = { undone: 0, changedSince: 0 }
  const failures = { lost: 0, orderNotRestored: 0, othersReordered: 0 }

  /** The order an older version leaves: it only writes `order`. */
  const moveAsOlder = (uuids: readonly string[]) => {
    for (const [index, uuid] of shuffle(uuids).entries())
      db.update(checklistItems)
        .set({ order: index * 2 + 1 })
        .where(eq(checklistItems.uuid, uuid))
        .run()
  }
  const position = () => String.fromCharCode(97 + next(12))
  const add = (uuid: string, order: number) =>
    db
      .insert(checklistItems)
      .values({
        uuid,
        eventUid: EVENT,
        content: uuid,
        isChecked: false,
        order,
        position: next(4) === 0 ? null : position(),
      })
      .run()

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
    for (const [index, uuid] of tasks.entries()) add(uuid, index)
    moveAsOlder(tasks)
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
      moveAsOlder(listed())
      if (next(2) === 0) {
        add("new", next(6) * 2)
        expected.add("new")
      }
    } else count.undone++
    const touched = new Set(chosen)
    const others = listed().filter((uuid) => !touched.has(uuid))
    writeStudentEdits(undo)

    const after = listed()
    if (after.length !== expected.size || after.some((id) => !expected.has(id)))
      failures.lost++
    if (!isChangedSince && after.join() !== before.join())
      failures.orderNotRestored++
    const stillThere = new Set(others)
    if (after.filter((uuid) => stillThere.has(uuid)).join() !== others.join())
      failures.othersReordered++
  }

  if (process.env.SEQUENCES) console.log(JSON.stringify({ count, failures }))
  expect(failures).toEqual({ lost: 0, orderNotRestored: 0, othersReordered: 0 })
}, 600_000)
