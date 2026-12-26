/** @jest-environment ./jest/node-environment.js */

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native"
import { type Fields, SYNC_FORMAT } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"
import { Alert } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import { calendarEvents, db, syncStorage, writeStudentEdits } from "@/db"
import { eraseIdentity } from "@/features/account/data/session/identity"
import {
  EventDetailsScreen,
  EventDetailsView,
} from "@/features/calendar/ui/event-details-screen"
import i18n from "@/i18n"
import { type AppUnderTest, openApp } from "@/test-support/account-phone"
import {
  type AccountServers,
  createAccountServers,
  type Student,
} from "@/test-support/account-servers"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { joinWith } from "@/test-support/phones"
import { classRow, insertCalendars } from "@/test-support/task-database"
import { BASKET_RULE } from "@/test-support/weekly-series"

import PersonalEventFormScreen from "./personal-event-form-screen"

// The student opens an event that another device has just changed. The phone asks the
// account at once, with its real session, engine and database.

const mockParams = jest.fn((): object => ({}))
jest.mock("expo-router", () => {
  const router = {
    back: jest.fn(),
    push: jest.fn(),
    canDismiss: jest.fn(),
    dismiss: jest.fn(),
  }
  return {
    router,
    useRouter: () => router,
    useFocusEffect: jest.fn(),
    useNavigation: jest.requireActual("@/test-support/form-sheet")
      .mockUseNavigation,
    useLocalSearchParams: () => mockParams(),
    Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  }
})
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual<object>("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

const BASKET = {
  title: "Basketball",
  color: "#E91E63",
  time: { startsAt: "2026-10-15T16:30:00Z", endsAt: "2026-10-15T18:00:00Z" },
  repeat: BASKET_RULE,
}
const DENTIST = {
  title: "Dentist",
  color: "#E91E63",
  time: { startsAt: "2026-10-27T09:00:00Z", endsAt: "2026-10-27T09:30:00Z" },
}
const THE_29TH = { uid: "basket", day: "2026-10-29" }

let database: NodeExpoDatabase
let servers: AccountServers
let student: Student
let app: AppUnderTest
let isOnline = true
const alert = jest.spyOn(Alert, "alert")
const fetch = jest.spyOn(globalThis, "fetch")

/** All that can end without waiting ends: far longer than the two seconds of a check. */
const settle = () => act(() => jest.advanceTimersByTimeAsync(10_000))

/** Another device of the student changes these events, by id. */
async function writeElsewhere(events: Readonly<Record<string, Fields>>) {
  const { memory } = await syncStorage.read([])
  const at = new Date().toISOString()
  const { account, epoch, position } = memory!
  const said = servers.model.sync(student.identity.person, {
    account,
    epoch,
    position,
    sentAt: at,
    format: SYNC_FORMAT,
    changes: Object.entries(events).map(([record, set]) => ({
      id: globalThis.crypto.randomUUID(),
      kind: "personalEvent",
      record,
      at,
      seen: servers.model.getCourse(student.identity.person)!.position,
      set,
    })),
  })
  expect(said).toMatchObject({
    answer: { results: Object.keys(events).map(() => ({ status: "ok" })) },
  })
}

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date("2026-10-14T08:00:00Z"),
    doNotFake: ["queueMicrotask", "nextTick"],
  })
  alert.mockReset()
  isOnline = true
  clearAppDatabase(database)
  resetLoginServer()
  eraseIdentity()
  servers = createAccountServers()
  student = servers.createStudent("lea", IDENTITIES.google)
  fetch.mockReset().mockImplementation((input, init) => {
    if (!isOnline) return Promise.reject(new TypeError("Network failed"))
    return Promise.resolve(servers.serve(String(input), init))
  })
  app = await openApp()
})
afterEach(() => {
  app.stop()
  jest.useRealTimers()
})

/** Signed in, with both events, and nothing left to ask. */
async function signIn() {
  await joinWith(app, student)
  await writeElsewhere({ basket: BASKET, dentist: DENTIST })
  await app.account.client.syncNow()
  await settle()
}
/** What the phone asks of our server while the student does this. */
async function askedBy(work: () => Promise<unknown>) {
  const before = servers.requests.length
  await work()
  await settle()
  return servers.requests.slice(before).map(({ route }) => route)
}
const ONCE = ["POST /v1/sync"]

const openDetails = async () => {
  await render(<EventDetailsScreen />, { wrapper: GestureHandlerRootView })
  await waitFor(() => screen.getByTestId("event-details-hero"))
}
const openForm = async () => {
  await render(<PersonalEventFormScreen />)
  await waitFor(() => screen.getByTestId("personal-event-title-input"))
}
const hero = () => screen.getByTestId("event-details-hero")
const title = () => screen.getByTestId("personal-event-title-input")
const save = async () => {
  await act(async () => {
    fireEvent.press(screen.getByTestId("toolbar-button-checkmark"))
  })
  await settle()
}
const dentistInAccount = () =>
  servers.model
    .read(student.identity.person)
    .find(({ record }) => record === "dentist")?.fields

it.each([
  ["an event", { uid: "dentist" }, DENTIST],
  ["a date of a series", THE_29TH, BASKET],
])(
  "asks once for the details of %s, then its form has the change of another device",
  async (_, params, fields) => {
    await signIn()
    mockParams.mockReturnValue(params)
    await writeElsewhere({ [params.uid]: { ...fields, title: "Handball" } })

    expect(await askedBy(openDetails)).toEqual(ONCE)
    expect(hero()).toHaveTextContent(/Handball/)

    expect(await askedBy(openForm)).toEqual(ONCE)
    expect(title()).toHaveProp("value", "Handball")
    expect(alert).not.toHaveBeenCalled()
  },
)

it("shows the change of another device in the form, and saves both", async () => {
  await signIn()
  mockParams.mockReturnValue({ uid: "dentist" })
  await writeElsewhere({ dentist: { ...DENTIST, location: "Lyon" } })
  await openDetails()
  await settle()
  await openForm()
  expect(screen.getByTestId("personal-event-location-input")).toHaveProp(
    "value",
    "Lyon",
  )
  await act(async () => {
    fireEvent.changeText(title(), "Dentist, bring the x-ray")
  })
  await save()
  expect(dentistInAccount()).toMatchObject({
    title: "Dentist, bring the x-ray",
    location: "Lyon",
  })
})

it("keeps the change that arrives in an open form, and saves what is typed beside it", async () => {
  await signIn()
  mockParams.mockReturnValue({ uid: "dentist" })
  await writeElsewhere({ dentist: { ...DENTIST, title: "Orthodontist" } })
  await openForm()
  await settle()
  expect((await syncStorage.read("all")).records).toContainEqual(
    expect.objectContaining({
      record: "dentist",
      fields: expect.objectContaining({ title: "Orthodontist" }),
    }),
  )
  await act(async () => {
    fireEvent.changeText(
      screen.getByTestId("personal-event-location-input"),
      "Lyon",
    )
  })
  await save()
  expect(dentistInAccount()).toMatchObject({
    title: "Orthodontist",
    location: "Lyon",
  })
})

it.each([
  ["an id that nobody has", { uid: "unknown" }],
  ["the id of a class", { uid: "class-1" }],
])("asks nothing for a form whose link has %s", async (_, params) => {
  await signIn()
  insertCalendars("cal-1")
  db.insert(calendarEvents)
    .values(classRow({ uid: "class-1", calendarId: "cal-1" }))
    .run()
  mockParams.mockReturnValue(params)
  expect(
    await askedBy(async () => {
      await render(<PersonalEventFormScreen />)
    }),
  ).toEqual([])
  expect(screen.queryByTestId("personal-event-title-input")).toBeNull()
})

it("asks again when the form of the same event is opened again", async () => {
  await signIn()
  mockParams.mockReturnValue({ uid: "dentist" })
  expect(await askedBy(openForm)).toEqual(ONCE)
  await screen.unmount()
  expect(await askedBy(openForm)).toEqual(ONCE)
})

it("asks again when the same event is opened again beside the calendar", async () => {
  await signIn()
  const pane = await render(<EventDetailsView uid="dentist" />, {
    wrapper: GestureHandlerRootView,
  })
  await settle()
  const select = (uid: string | undefined) => () =>
    Promise.resolve(pane.rerender(<EventDetailsView uid={uid} />))
  expect(await askedBy(select(undefined))).toEqual([])
  expect(await askedBy(select("dentist"))).toEqual(ONCE)
})

it("opens the details and the form at once without network, and says nothing", async () => {
  await signIn()
  mockParams.mockReturnValue({ uid: "dentist" })
  isOnline = false
  await openDetails()
  expect(hero()).toHaveTextContent(/Dentist/)
  await settle()
  await openForm()
  expect(title()).toHaveProp("value", "Dentist")
  await settle()
  expect(alert).not.toHaveBeenCalled()
})

it("asks nothing for a new event", async () => {
  await signIn()
  mockParams.mockReturnValue({})
  expect(await askedBy(openForm)).toEqual([])
})

it("asks nothing signed out", async () => {
  writeStudentEdits([
    {
      do: "create",
      kind: "personalEvent",
      record: "dentist",
      fields: DENTIST,
    },
  ])
  mockParams.mockReturnValue({ uid: "dentist" })
  await openDetails()
  await openForm()
  await settle()
  expect(fetch).not.toHaveBeenCalled()
})
