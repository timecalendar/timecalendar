import {
  dateFormValuesOf,
  type EventFormValues,
  seenOf,
  type SeriesAnswer,
  type SeriesContent,
  type SeriesEdit,
  type SeriesRequest,
} from "@timecalendar/client-core/events"
import { calendarOf } from "../../../../../client-core/test/seriesEdits"
import {
  askSeries,
  editSeries,
  seriesContentOf,
} from "../../calendar/store/seriesEdits"
import type {
  WorkspaceWork,
  writeWorkspace,
} from "../../calendar/store/workspaceWriter"
import { BASKET } from "../../calendar/testing/weeklySeries"
import { readRows } from "./seriesContent"

// What another device or tab does to a series: its real edits, with their real undo.

/** Every Thursday from 15 October to 12 November 2026. */
export const BASKETS: SeriesContent = seriesContentOf({
  personalEvents: [
    { ...BASKET, repeat: { ...BASKET.repeat, until: "2026-11-12" } },
  ],
  dateMarks: [],
  tasks: [],
})
export const THURSDAYS = ["10-15", "10-22", "10-29", "11-05", "11-12"]
export const FRIDAYS = ["10-16", "10-23", "10-30", "11-06", "11-13"]
const DAY_MS = 24 * 60 * 60 * 1000
const RANGE = { from: new Date("2026-01-01"), to: new Date("2027-12-31") }

/** The one write function, for a browser. */
export type Write = <R>(
  work: WorkspaceWork<R>,
) => Promise<Awaited<ReturnType<typeof writeWorkspace<R>>>>

export const read = async (write: Write) => (await write(readRows)).value

/** "10-15 Basket", with the texts of its tasks. */
export const linesOf = (content: SeriesContent) =>
  calendarOf(content, RANGE).map(({ date, tasks }) =>
    [
      date.startsAt.toISOString().slice(5, 10),
      date.event.title,
      ...tasks.map(({ text }) => text),
    ].join(" "),
  )
export const named = (days: readonly string[], title = "Basket") =>
  days.map((day) => `${day} ${title}`)

export const requestOn = async (
  write: Write,
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
): Promise<SeriesRequest> => {
  const date = calendarOf(await read(write), RANGE).find(({ date: one }) =>
    one.startsAt.toISOString().startsWith(`2026-${day}`),
  )?.date
  if (!date) throw new Error(`No date on ${day}`)
  return {
    ...seenOf(date),
    edit: editOf(dateFormValuesOf(date)),
  }
}
export const deletion = (): SeriesEdit => ({ do: "delete" })
const change =
  (changes: (opened: EventFormValues) => Partial<EventFormValues>) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: {
      opened,
      saved: { ...opened, ...changes(opened) },
      zone: "Europe/Paris",
    },
  })
export const renameTo = (title: string) => change(() => ({ title }))
export const rename = renameTo("Handball")
/** "Jamais": the dates that follow are deleted. */
export const stopHere = (opened: EventFormValues): SeriesEdit => ({
  do: "change",
  form: { opened, saved: opened, zone: "Europe/Paris" },
  repeat: null,
})
export const moveBy = (days: number) =>
  change(({ startsAt, endsAt }) => ({
    startsAt: new Date(startsAt.getTime() + days * DAY_MS),
    endsAt: new Date(endsAt.getTime() + days * DAY_MS),
  }))

export async function ask(write: Write, request: SeriesRequest) {
  const { value: asked } = await write(askSeries(request))
  if (!asked) throw new Error("Nothing to ask")
  return asked
}

/** Gives the undo. */
export async function edit(
  write: Write,
  day: string,
  editOf: (opened: EventFormValues) => SeriesEdit,
  answer: SeriesAnswer,
) {
  const request = await requestOn(write, day, editOf)
  const asked = await ask(write, request)
  const { value: result } = await write(editSeries(request, asked, answer))
  if (result.status !== "saved") throw new Error("Not saved")
  return result.undo
}

/** Another device made a part from 29 October too, on Wednesdays. */
export const addSecondPart = (write: Write) =>
  write(async (tx) => {
    const rows = await tx.all("personalEvents")
    const part = rows.find(({ title }) => title === "Handball")!
    await tx.add("personalEvents", {
      ...part,
      id: "a-second-part",
      title: "Swimming",
      time: {
        start: "2026-10-28T17:30:00.000Z",
        end: "2026-10-28T19:00:00.000Z",
      },
      repeat: { ...part.repeat!, from: "2026-10-28", shift: -1 },
    })
  })

/** Two devices each made one part from 29 October, without knowing of each other. */
export const cutTwice = async (write: Write) => {
  await edit(write, "10-29", rename, "following")
  await addSecondPart(write)
}
