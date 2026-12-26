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
    const isOnDeletedEvent = (fields: Record<string, unknown>) => {
      const owner = eventOfTask(fields)
      return owner !== null && !!work.find("personalEvent", owner)?.deletedAt
    }
    return {
      // Without room for a marker, the task is refused as any new item.
      insteadOfCreation: ({ record }, fields) =>
        isOnDeletedEvent(fields) && work.hasRoomForAnItem()
          ? { status: "gone", version: work.mark("task", record).version }
          : null,

      // Whichever comes first, the move or the deletion of the event, the task is
      // deleted with it. That deletion had not seen it, so all of it is offered back.
      insteadOfEdit: ({ record }, fields, present, { win }) => {
        const winning = win(present, fields)
        if (!isOnDeletedEvent(winning)) return null
        const discarded = { ...present.fields, ...winning }
        const { version } = work.mark("task", record, {
          discarded,
          written: Object.keys(winning),
        })
        return { status: "gone", version }
      },

      // The student deleted its event, and never saw that another device had moved the
      // task elsewhere later. The change has the time of its own move to that event.
      insteadOfDeletion: ({ isWithEvent }, present, { win }) => {
        const { owner } = present.fields
        if (!isWithEvent || "owner" in win(present, { owner })) return null
        const { version } = present.fieldVersions.owner
        return { status: "older", version }
      },
    }
  },
}
