import "fake-indexeddb/auto"
import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import {
  inAccount,
  newWorld,
  openJoined,
  openPage,
  server,
  world,
  writeElsewhere,
} from "../testing/accountBrowser"

// The student opens an event that another device has just changed. The page asks the
// account at once, on its real storage, engine and connection.

vi.mock("@/modules/calendar/data/repeatServerFns", () => ({
  readIsRepeatOffered: () => Promise.resolve(true),
}))
// They open the timetable with an account, which is slow on a busy computer.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const BASKET = {
  title: "Basket",
  color: "#E91E63",
  time: { startsAt: "2026-10-15T16:30:00Z", endsAt: "2026-10-15T18:00:00Z" },
  repeat: {
    from: "2026-10-15",
    shift: 0,
    every: 1,
    unit: "week",
    weekdays: null,
    until: "2026-12-17",
    zone: "Europe/Paris",
  },
}
const DENTIST = {
  title: "Dentiste",
  color: "#E91E63",
  time: { startsAt: "2026-10-27T09:00:00Z", endsAt: "2026-10-27T09:30:00Z" },
}
const EVENTS = { basket: BASKET, dentist: DENTIST }
const TUESDAY = "Mardi 27 octobre"
const THURSDAY = "Jeudi 29 octobre"

beforeEach(async () => {
  installBrowserLocks()
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => server.isOnline)
  await newWorld()
})
afterEach(async () => {
  await newWorld()
  vi.restoreAllMocks()
})

/** The timetable, with the code of the page that is open and not of this file. */
async function showTimetable() {
  const [{ renderWithProviders }, { SeriesPage }] = await Promise.all([
    import("@/test/render"),
    import("@/modules/calendar/testing/SeriesPage"),
  ])
  renderWithProviders(<SeriesPage day="2026-10-26" />)
}
/** Longer than the two seconds after an answer, when a request may still leave. */
const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 2_500)))

/** A page of the student with both events, that has nothing left to ask. */
async function openTimetable() {
  const page = await openJoined("A")
  writeElsewhere("A", EVENTS)
  await page.client.syncNow()
  await showTimetable()
  await settle()
  world.calls = []
  return page
}

const press = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }))
const openOn = async (day: string) => {
  const region = await screen.findByRole("region", { name: day })
  await userEvent.click(within(region).getByRole("button"))
  return screen.findByRole("dialog")
}

it.each([
  ["an event", TUESDAY, "dentist", DENTIST],
  ["a date of a series", THURSDAY, "basket", BASKET],
])(
  "asks once for the details of %s, which get the change of another device, and once for its form",
  async (_, day, record, fields) => {
    await openTimetable()
    writeElsewhere("A", { [record]: { ...fields, title: "Handball" } })

    const details = await openOn(day)
    await waitFor(() => expect(details).toHaveTextContent("Handball"))
    await settle()
    expect(world.calls).toEqual(["sync"])

    writeElsewhere("A", { [record]: { ...fields, title: "Natation" } })
    await press("Modifier")
    await screen.findByLabelText("Titre")
    await settle()
    expect(world.calls).toEqual(["sync", "sync"])
  },
)

it("shows the change of another device in the form, and saves both", async () => {
  await openTimetable()
  writeElsewhere("A", { dentist: { ...DENTIST, title: "Orthodontiste" } })

  const details = await openOn(TUESDAY)
  await waitFor(() => expect(details).toHaveTextContent("Orthodontiste"))
  await press("Modifier")
  expect(await screen.findByLabelText("Titre")).toHaveValue("Orthodontiste")
  await userEvent.type(screen.getByLabelText("Lieu"), "Lyon")
  await press("Enregistrer")
  await waitFor(() =>
    expect(inAccount("A", "personalEvent")).toContainEqual(
      expect.objectContaining({ title: "Orthodontiste", location: "Lyon" }),
    ),
  )
})

it("keeps the change that arrives in an open form, and saves what is typed beside it", async () => {
  const page = await openTimetable()
  await openOn(TUESDAY)
  await settle()

  writeElsewhere("A", { dentist: { ...DENTIST, title: "Orthodontiste" } })
  await press("Modifier")
  await screen.findByLabelText("Titre")
  await waitFor(() =>
    expect(page.workspace().personalEvents).toContainEqual(
      expect.objectContaining({ title: "Orthodontiste" }),
    ),
  )
  await userEvent.type(screen.getByLabelText("Lieu"), "Lyon")
  await press("Enregistrer")
  await waitFor(() =>
    expect(inAccount("A", "personalEvent")).toContainEqual(
      expect.objectContaining({ title: "Orthodontiste", location: "Lyon" }),
    ),
  )
})

it("opens the details and the form at once without network, and says nothing", async () => {
  await openTimetable()
  server.isOnline = false
  const details = await openOn(TUESDAY)
  expect(details).toHaveTextContent("Dentiste")
  await press("Modifier")
  expect(await screen.findByLabelText("Titre")).toHaveValue("Dentiste")
  await settle()
  expect(screen.queryByRole("alert")).toBeNull()
  expect(screen.queryByRole("progressbar")).toBeNull()
  expect(document.querySelector("[data-sonner-toast]")).toBeNull()
})

it("does not ask for a new event", async () => {
  await openTimetable()
  await press("New event")
  await screen.findByLabelText("Titre")
  await settle()
  expect(world.calls).toEqual([])
})

it.each([
  ["signed out", true],
  ["with the accounts closed", false],
])("asks nothing %s", async (_, isOn) => {
  world.isOn = isOn
  const page = await openPage()
  await page.actions.addPersonalEvent({
    title: "Dentiste",
    color: "#E91E63",
    time: {
      startsAt: new Date(DENTIST.time.startsAt),
      endsAt: new Date(DENTIST.time.endsAt),
    },
    location: null,
    description: null,
  })
  await showTimetable()
  await settle()
  world.calls = []

  await openOn(TUESDAY)
  await press("Modifier")
  await screen.findByLabelText("Titre")
  await settle()
  expect(world.calls).toEqual([])
})
