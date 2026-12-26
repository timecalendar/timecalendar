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
    await loadTasksOf(
      work,
      deleted.map(({ record }) => record),
    )
    return {
      deletedWith: (event) =>
        work
          .itemsOf("task")
          .filter(
            (task) => !task.deletedAt && eventOfTask(task.fields) === event,
          )
          .sort(byId),
    }
  },
}
