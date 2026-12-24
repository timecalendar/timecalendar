import { isUsableId } from "modules/sync/kinds/clean-text"
import {
  position,
  taskOwner,
  text,
  trueOrFalse,
} from "modules/sync/kinds/field-checks"
import type { KindRules } from "modules/sync/kinds/kind-rules"
import { SYNC_LIMITS } from "modules/sync/kinds/sync-limits"
import { type TaskFields, taskKind } from "modules/sync/kinds/task.model"
import { eventOfTask } from "modules/sync/kinds/task-owner"

export const taskRules: KindRules<TaskFields> = {
  kind: taskKind,
  fields: {
    owner: taskOwner,
    text: text(SYNC_LIMITS.texts.task.text),
    done: trueOrFalse,
    position,
  },
  offeredBack: ["text"],
  open: async (work, changes) => {
    const events = changes
      .map(({ set }) => eventOfTask(set ?? {}))
      // Not checked yet: anything can be there.
      .filter(isUsableId)
    await work.load(
      events.map((recordId) => ({ kind: "personalEvent", recordId })),
    )
    return {
      insteadOfCreation: ({ record }, fields) => {
        const owner = eventOfTask(fields)
        const event = owner && work.find("personalEvent", owner)
        // Without room for a marker, the task is refused as any new item.
        return event && event.deletedAt && work.hasRoomForAnItem()
          ? { status: "gone", version: work.mark("task", record).version }
          : null
      },
    }
  },
}
