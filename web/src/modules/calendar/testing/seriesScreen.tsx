import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { Day } from "@timecalendar/client-core/events"
import { renderWithProviders } from "@/test/render"
import { datesInRange, splitEvents } from "../business/eventDates"
import { useWorkspaceStore } from "../store/calendarStore"
import { SeriesPage, tileOn } from "./SeriesPage"

// What a test does with the page of the weekly practice, and what it sees there.

const allDates = () => {
  const { personalEvents: rows, dateMarks: marks } =
    useWorkspaceStore.getState()
  const events = { ...splitEvents({ rows, marks }, ""), tasksOf: () => [] }
  const range = { start: new Date("2026-01-01"), end: new Date("2027-12-31") }
  return datesInRange(events, range)
}

/** The dates that show, as "10-15 18:30 Basket". */
export const shownDates = () =>
  allDates().map(({ start, title }) => {
    const [day, hour] = new Date(start)
      .toLocaleString("sv-SE", { timeZone: "Europe/Paris" })
      .split(" ")
    return `${day!.slice(5)} ${hour!.slice(0, 5)} ${title}`
  })

/** The date of a day, as a screen gives it to an edit. */
export const dateOn = (day: Day) => {
  const date = allDates().find(({ start }) => start.startsWith(day))
  if (!date) throw new Error(`No date on ${day}`)
  return date
}

/** With the practice of 22 October on Friday 23, and the one of 5 November removed. */
export const ALL_DATES = [
  "10-15 18:30 Basket",
  "10-23 18:30 Basket",
  "10-29 18:30 Basket",
  "11-12 18:30 Basket",
  "11-19 18:30 Basket",
  "11-26 18:30 Basket",
  "12-03 18:30 Basket",
  "12-10 18:30 Basket",
  "12-17 18:30 Basket",
]

export const button = (name: string | RegExp) =>
  screen.findByRole("button", { name })
export const click = async (name: string | RegExp) =>
  userEvent.click(await button(name))

/** A question that just appeared takes no answer: a second press was for the page before. */
export const questionTakesAnswers = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 550)))

export const openDate = async (day: Day, tile: string) => {
  renderWithProviders(<SeriesPage day={day} />)
  await userEvent.click(tileOn(tile))
  return screen.findByRole("dialog")
}
export const openThe29th = () => openDate("2026-10-26", "Jeudi 29 octobre")
