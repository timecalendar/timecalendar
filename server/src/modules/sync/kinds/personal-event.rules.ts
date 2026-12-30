import type { SyncItem } from "modules/sync/engine/sync-item"
import {
  color,
  eventTime,
  orNull,
  text,
  yesOrNo,
} from "modules/sync/kinds/field-checks"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import {
  type PersonalEventFields,
  personalEventKind,
} from "modules/sync/kinds/personal-event.model"
import { dateOfSeries, repeat } from "modules/sync/kinds/repeat-checks"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { eventOfTask, loadTasksOf } from "modules/sync/kinds/task-owner"

const { title, location, description } = SYNC_LIMITS.texts.personalEvent

const byId = (a: { recordId: string }, b: { recordId: string }) =>
  a.recordId < b.recordId ? -1 : 1

export const personalEventRules: KindRules<PersonalEventFields> = {
  kind: personalEventKind,
  fields: {
    title: text(title),
    color,
    time: eventTime,
    location: orNull(text(location)),
    description: orNull(text(description)),
    exam: orNull(yesOrNo),
    repeat: orNull(repeat),
    partOf: orNull(dateOfSeries),
  },
  offeredBack: ["title", "time", "location", "description", "repeat"],
  open: async (work, changes) => {
    const deleted = changes.filter((change) => change.isDeletion)
    if (deleted.length === 0) return {}
    await loadTasksOf(
      work,
      deleted.map(({ record }) => record),
    )
    // Index live tasks by owning personalEvent once (and keep up to date as
    // earlier changes in the same request create, move, or delete tasks) so
    // bulk event deletions are O(N + M) instead of O(N * M).
    const tasksByEvent = new Map<string, Set<string>>()
    const eventByTask = new Map<string, string>()
    const trackTask = (task: SyncItem) => {
      const previous = eventByTask.get(task.recordId)
      const current = task.deletedAt ? null : eventOfTask(task.fields)
      if (previous === current) return
      if (previous !== undefined) {
        const set = tasksByEvent.get(previous)
        set?.delete(task.recordId)
        if (set?.size === 0) tasksByEvent.delete(previous)
      }
      if (current === null) {
        eventByTask.delete(task.recordId)
      } else {
        eventByTask.set(task.recordId, current)
        let set = tasksByEvent.get(current)
        if (!set) {
          set = new Set()
          tasksByEvent.set(current, set)
        }
        set.add(task.recordId)
      }
    }
    work.observe("task", trackTask)

    return {
      deletedWith: (event) => {
        const ids = tasksByEvent.get(event)
        if (!ids || ids.size === 0) return []
        const tasks: SyncItem[] = []
        for (const id of ids) {
          const task = work.find("task", id)
          if (task && !task.deletedAt && eventOfTask(task.fields) === event) {
            tasks.push(task)
          }
        }
        return tasks.sort(byId)
      },
    }
  },
}
