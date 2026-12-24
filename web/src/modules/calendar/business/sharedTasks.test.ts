import { copyClass } from "@timecalendar/client-core/classes"
import examples from "@timecalendar/client-core/examples/tasks.json"
import { describe, expect, it } from "vitest"
import type { TaskRow } from "../store/workspaceRows"
import { openTimetable } from "../testing/exampleTimetable"
import type { MarkableClass } from "./classMarks"
import { matchWorkspaceTasks, withTaskCounts } from "./tasks"

// The table of examples of the package, run on the rows and the timetable of the
// website.

type Owner = { class?: string; classId?: string; personalEvent?: string }

const idsOf = (tasks: readonly { id: string }[] = []) =>
  tasks.map(({ id }) => id)

describe("the website gives the tasks as the shared rules do", () => {
  it.each(examples.owners)("$name", ({ expected, ...example }) => {
    const before = openTimetable(example.before)
    const ownerOf = (owner: Owner): TaskRow["owner"] => {
      if (owner.personalEvent !== undefined) return owner.personalEvent
      // The id of a class alone, or an owner of a newer version.
      if (owner.class === undefined) return owner as { classId: string }
      const event = before.eventOf(example.before.indexOf(owner.class))
      return copyClass(event!, before.timetable)!
    }
    const tasks = Object.entries(example.tasks as Record<string, Owner>)
    const rows = tasks.map(([id, owner], rank): TaskRow => ({
      id,
      owner: ownerOf(owner),
      text: id,
      done: false,
      position: `${rank + 1}V`,
    }))
    const today = openTimetable(example.after, example)
    const matched = matchWorkspaceTasks(
      rows.toReversed(),
      today.calendars,
      today.timetables,
      (example.personalEvents ?? []).map((id) => ({ id })),
    )

    const classes = Object.entries(expected.classes as Record<string, string[]>)
    const eventOf = (name: string) =>
      today.eventOf(example.after.indexOf(name)) as MarkableClass
    for (const [name, ids] of classes)
      expect(idsOf(matched.tasksOf(eventOf(name)))).toEqual(ids)
    expect(matched.classes).toHaveLength(classes.length)
    expect(
      Object.fromEntries(
        [...matched.personalEvents].map(([id, own]) => [id, idsOf(own)]),
      ),
    ).toEqual(expected.personalEvents)
    expect(idsOf(matched.withoutOwner)).toEqual(expected.withoutOwner)

    // The count is on every event of the class, and on no other.
    const counted = withTaskCounts(today.events, matched).filter(
      ({ taskCount }) => taskCount,
    )
    const withTasks = matched.classes.flatMap(({ events }) => events)
    expect(counted).toHaveLength(withTasks.length)
  })
})
