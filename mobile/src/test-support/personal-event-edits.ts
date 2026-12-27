import type {
  EventFormValues,
  SeriesAnswer,
  SeriesEdit,
} from "@timecalendar/client-core/events"

import type { EventDate } from "@/features/calendar/data"
import {
  getById,
  type PersonalEvent,
  toDateOnScreen,
  toSeenDate,
} from "@/features/personal-events/data"
import {
  askSeries,
  editSeries,
  EventChangedError,
} from "@/features/personal-events/data/series-edits"
import { initialEventFormValues } from "@/features/personal-events/form"

import { ZONE } from "./series-requests"

// What a student does to an event from its page, asked and answered at once. The answer
// has to be given for an event that repeats.

async function editEvent(
  { uid, day }: EventDate,
  editOf: (event: PersonalEvent) => SeriesEdit,
  answer?: SeriesAnswer,
): Promise<void> {
  const event = await getById(uid, day)
  if (!event) throw new Error("The personal event is no longer there")
  const request = {
    ...toSeenDate(toDateOnScreen(event)),
    edit: editOf(event),
  }
  const first = askSeries(request, ZONE)
  if (first.status !== "asked") throw new EventChangedError()
  const { question } = first.asked
  const given = question.ask === "nothing" ? question.answer : answer
  if (!given) throw new Error("This event repeats: which dates?")
  const { status } = editSeries(request, first.asked, given, ZONE)
  if (status !== "saved") throw new EventChangedError()
}

export const changeEvent = (
  date: EventDate,
  changes: Partial<EventFormValues>,
  answer?: SeriesAnswer,
) =>
  editEvent(
    date,
    (event) => {
      const opened = initialEventFormValues(event, {
        now: new Date(),
        zone: ZONE,
      })
      return {
        do: "change",
        form: { opened, saved: { ...opened, ...changes }, zone: ZONE },
      }
    },
    answer,
  )

export const deleteEvent = (date: EventDate, answer?: SeriesAnswer) =>
  editEvent(date, () => ({ do: "delete" }), answer)
