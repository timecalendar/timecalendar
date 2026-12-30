import { describe, expect, it, vi } from "vitest"
import classExamples from "../examples/classes.json"
import examples from "../examples/tasks.json"
import { copyClass, indexTimetable, type TimetableClass } from "../src/classes"
import { locate } from "../src/classes/find"
import type { SubjectKey } from "../src/subjects"
import { isPosition } from "../src/sync/comparison/positions"
import type { TaskOwner } from "../src/sync/contract"
import {
  cleanTaskText,
  compareTasks,
  matchTasks,
  moveTask,
  type OwnedTask,
  type PlacedTask,
  placeAfter,
  placeTask,
  taskCountOf,
  validateTaskText,
} from "../src/tasks"
import { describeTaskMoves } from "./taskExamples"

type Positions = Record<string, string | undefined>

const tasksOf = (positions: Positions): PlacedTask[] =>
  Object.entries(positions).map(([id, position = ""]) => ({ id, position }))
const orderOf = (tasks: readonly PlacedTask[]) =>
  [...tasks].sort(compareTasks).map(({ id }) => id)
const save = (tasks: readonly PlacedTask[], changed: readonly PlacedTask[]) => [
  ...tasks.filter(({ id }) => changed.every((task) => task.id !== id)),
  ...changed,
]
const positionsOf = (tasks: readonly PlacedTask[]): Positions =>
  Object.fromEntries(tasks.map(({ id, position }) => [id, position]))

describe("the order of tasks", () => {
  it.each(examples.orders)("reads $name", ({ tasks, order }) => {
    expect(orderOf(tasksOf(tasks))).toEqual(order)
    expect(orderOf(tasksOf(tasks).reverse())).toEqual(order)
  })

  it.each(examples.places)("puts a task $name", ({ tasks, index, saved }) => {
    const before = tasksOf(tasks)
    const changed = placeTask(before, "new", index)
    expect(positionsOf(changed)).toEqual(saved)
    const expected = orderOf(before)
    expected.splice(index, 0, "new")
    expect(orderOf(save(before, changed))).toEqual(expected)
  })

  it.each([0, 1, 62, 63, 2000])("gives %i tasks their first place", (count) => {
    const positions = placeAfter("", count) ?? []
    expect(positions).toHaveLength(count)
    expect([...new Set(positions)].sort()).toEqual(positions)
    expect(positions.every(isPosition)).toBe(true)
  })

  it("writes one task alone for each of 500 insertions at one place", () => {
    let after = { id: "b", position: "2V" }
    for (let rank = 0; rank < 500; rank += 1) {
      const id = `task-${rank}`
      const changed = placeTask([{ id: "a", position: "1V" }, after], id, 1)
      expect(changed.map((task) => task.id)).toEqual([id])
      expect(changed[0]?.position).toMatch(/^[0-9A-Za-z]{0,127}[1-9A-Za-z]$/u)
      after = changed[0] ?? after
    }
  })

  it("spreads the neighbours when a position would be too long", () => {
    const tasks = tasksOf({
      a: `1${"0".repeat(126)}1`,
      b: `1${"0".repeat(126)}2`,
    })
    const changed = placeTask(tasks, "new", 1)
    expect(positionsOf(changed)).toEqual({ new: "20V", b: "21V" })
  })

  it("keeps the order asked for, whatever was done before", () => {
    // A small generator, so a failure comes back.
    let state = 7
    const below = (max: number) => {
      state = (state * 48271) % 2147483647
      return state % max
    }
    let tasks = tasksOf({ a: "V", b: "V", c: "V0", d: "zz", e: "" })
    for (let step = 0; step < 3000; step += 1) {
      const order = orderOf(tasks)
      const id =
        order.length < 12 ? `t${step}` : (order[below(order.length)] ?? "")
      const others = order.filter((other) => other !== id)
      const index = below(others.length + 1)
      tasks = save(tasks, placeTask(tasks, id, index))
      others.splice(index, 0, id)
      expect(orderOf(tasks)).toEqual(others)
      if (tasks.length === 12 && below(4) === 0)
        tasks = tasks.filter((task) => task.id !== others[below(12)])
    }
  })
})

const inList = (ids: readonly string[]) =>
  tasksOf(Object.fromEntries(ids.map((id, rank) => [id, `${rank + 1}V`])))

describeTaskMoves("the shared rule of a move", (ids, moved, direction) => {
  const tasks = inList(ids)
  const changed = moveTask(tasks, moved, direction)
  expect(changed.length).toBeLessThanOrEqual(1)
  return orderOf(save(tasks, changed))
})

// The phone keeps its own copy, in a file that ci-build-deploy.yml lists: a change
// there runs this test. It gives the same order, and numbers every task again.
const { moveEntry } = await vi.importActual<{
  moveEntry: (list: readonly string[], from: number, to: number) => string[]
}>("../../mobile/src/features/event-checklists/ui/reorder-math.ts")

describeTaskMoves("the phone's rule of a move", (ids, moved, direction) => {
  const from = ids.indexOf(moved)
  return moveEntry(ids, from, from + (direction === "up" ? -1 : 1))
})

describe("a move", () => {
  it("does nothing to a task that is gone", () => {
    expect(moveTask(inList(["a", "b"]), "c", "up")).toEqual([])
  })
})

describe("the text of a task", () => {
  it.each(examples.texts)("reads $name", ({ typed, saved, error }) => {
    expect(validateTaskText(typed)).toBe(error ?? null)
    if (saved !== undefined) expect(cleanTaskText(typed)).toBe(saved)
  })

  it.each(examples.longTexts)("reads $name", ({ character, count, error }) => {
    const text = character.repeat(count)
    expect(validateTaskText(` ${text} `)).toBe(error ?? null)
    expect(cleanTaskText(` ${text} `)).toBe(text)
  })
})

describe("the count of tasks", () => {
  it("says how many are done, and nothing without a task", () => {
    const tasks = [{ done: true }, { done: false }, { done: true }]
    expect(taskCountOf(tasks)).toEqual({ done: 2, total: 3 })
    expect(taskCountOf([])).toBeNull()
  })
})

const classes: Record<string, TimetableClass> = classExamples.classes
const classOf = (name: string) => {
  const event = classes[name]
  if (!event) throw new Error(`Unknown class ${name}`)
  return event
}
const timetableOf = (names: readonly string[], calendars?: string[]) => {
  const events = names.map(classOf)
  const ids = calendars ?? events.map(({ calendarId }) => calendarId ?? "")
  return indexTimetable(
    events,
    [...new Set(ids)].map((id) => ({ id })),
  )
}
const idsOf = (tasks: readonly { id: string }[] = []) =>
  tasks.map(({ id }) => id)

describe("the owner of a task", () => {
  it.each(examples.owners)("$name", ({ expected, ...example }) => {
    const tasks: Record<string, object> = example.tasks
    const before = timetableOf(example.before)
    const owned = Object.entries(tasks).map(([id, owner], rank): OwnedTask => ({
      id,
      position: `${rank + 1}V`,
      owner:
        "class" in owner
          ? { class: copyClass(classOf(String(owner.class)), before)! }
          : (owner as TaskOwner),
    }))
    const matched = matchTasks(
      owned.toReversed(),
      timetableOf(example.after, example.calendars),
      (example.personalEvents ?? []).map((id) => ({ id })),
    )

    expect(
      matched.classes.map((own) => [own.events[0], idsOf(own.tasks)]),
    ).toEqual(
      expect.arrayContaining(
        Object.entries(expected.classes).map(([name, ids]) => [
          classOf(name),
          ids,
        ]),
      ),
    )
    expect(
      Object.fromEntries(
        [...matched.personalEvents].map(([id, own]) => [id, idsOf(own)]),
      ),
    ).toEqual(expected.personalEvents)
    expect(idsOf(matched.withoutOwner)).toEqual(expected.withoutOwner)

    // Every task is there, once.
    expect(
      [
        ...matched.classes.flatMap((own) => idsOf(own.tasks)),
        ...[...matched.personalEvents.values()].flatMap(idsOf),
        ...idsOf(matched.withoutOwner),
      ].sort(),
    ).toEqual(Object.keys(tasks))

    for (const [name, ids] of Object.entries(example.opened ?? {}))
      expect(idsOf(matched.tasksOfClass(classOf(name)))).toEqual(ids)
  })

  it("gives nothing to a class without a usable start", () => {
    const { tasksOfClass } = matchTasks([], timetableOf(["C-1"]), [])
    expect(tasksOfClass({ ...classOf("C-1"), start: "" })).toEqual([])
  })

  it("matches unmatched classes identically to per-event locate() across all 4 rules and edge cases", () => {
    let state = 99
    const rand = (max: number) => {
      state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
      return Math.floor((state / 2 ** 32) * max)
    }
    const baseMs = Date.UTC(2026, 8, 1, 8, 0, 0)
    const dayMs = 86_400_000
    const starts = [
      new Date(baseMs).toISOString(),
      new Date(baseMs + 5 * dayMs).toISOString(),
      new Date(baseMs + 120 * dayMs).toISOString(),
      new Date(baseMs + 121 * dayMs).toISOString(),
      "invalid-start",
    ]
    const uids = ["U-1", "U-2", "U-3", "", "   "]
    const titles = ["Algèbre", "Physique", ""]
    const places = ["A101", "B202", "", null, undefined]

    const tasks = Array.from({ length: 120 }, (_, i) => {
      if (i % 10 === 0) {
        return {
          id: `pe-${i}`,
          position: `V${String(i).padStart(4, "0")}V`,
          owner: { personalEvent: `missing-pe-${i}` },
        }
      }
      const uid = uids[rand(uids.length)]!
      const title = titles[rand(titles.length)]!
      return {
        id: `t-${i}`,
        position: `V${String(i % 17).padStart(2, "0")}V`,
        owner: {
          class: {
            uid,
            title,
            ...(i % 9 === 0 ? { titleKey: "bad\nkey" as SubjectKey } : {}),
            start: starts[rand(starts.length)]!,
            location: places[rand(places.length)],
            calendarId: i % 2 === 0 ? "cal-a" : "cal-b",
            hadTwin: i % 3 === 0,
          },
        },
      }
    })

    const emptyTimetable = indexTimetable([], [{ id: "cal-a" }])
    const matched = matchTasks(tasks, emptyTimetable, [])

    for (let i = 0; i < 100; i += 1) {
      const ev = {
        uid: uids[rand(uids.length)]!,
        title: titles[rand(titles.length)]!,
        start: starts[rand(starts.length)]!,
        location: places[rand(places.length)],
        calendarId: i % 2 === 0 ? "cal-a" : "cal-b",
      }
      const alone = indexTimetable([ev], [])
      const expected = matched.withoutOwner.filter(({ owner }) =>
        locate("class" in owner ? owner.class : null, alone),
      )
      expect(matched.tasksOfClass(ev)).toEqual(expected)
    }
  })
})
