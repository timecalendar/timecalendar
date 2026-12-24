/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"

import { db, personalEvents, writeSyncOperations } from "@/db"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { insertPersonalEvent } from "@/test-support/task-database"

import PersonalEventFormScreen from "./personal-event-form-screen"

// Case 38, on the real form and a real database: an event is open when another
// device changes it.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ uid: "pers-1" }),
  router: { back: jest.fn(), canDismiss: jest.fn(), dismiss: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
  jest.clearAllMocks()
  insertPersonalEvent("pers-1")
})

const row = () => db.select().from(personalEvents).get()

async function open() {
  const view = await render(<PersonalEventFormScreen />)
  await waitFor(() => view.getByTestId("personal-event-title-input"))
  const type = (text: string) =>
    act(async () => {
      fireEvent.changeText(view.getByTestId("personal-event-title-input"), text)
    })
  const save = () =>
    act(async () => {
      fireEvent.press(view.getByTestId("toolbar-button-checkmark"))
    })
  return { view, type, save }
}

it("keeps what is typed, and saves only what the student changed", async () => {
  const { view, type, save } = await open()
  await type("Dentist, bring the x-ray")

  await act(async () => {
    writeSyncOperations([
      {
        do: "put",
        kind: "personalEvent",
        record: "pers-1",
        fields: {
          title: "Dentist moved",
          color: "#1E88E5",
          location: "12 rue des Lilas",
          exam: "forced",
          time: {
            startsAt: "2026-12-16T10:00:00.000Z",
            endsAt: "2026-12-16T11:00:00.000Z",
          },
        },
      },
    ])
  })
  expect(view.getByTestId("personal-event-title-input")).toHaveProp(
    "value",
    "Dentist, bring the x-ray",
  )

  await save()
  expect(router.back).toHaveBeenCalled()
  expect(row()).toMatchObject({
    title: "Dentist, bring the x-ray",
    color: "#1E88E5",
    location: "12 rue des Lilas",
    exam: "forced",
    startsAt: "2026-12-16T10:00:00.000Z",
    endsAt: "2026-12-16T11:00:00.000Z",
  })
})

it("does not bring back an event deleted meanwhile, and keeps what is typed", async () => {
  const { view, type, save } = await open()
  await type("Dentist, bring the x-ray")
  await act(async () => {
    writeSyncOperations([
      { do: "remove", kind: "personalEvent", record: "pers-1" },
    ])
  })
  await save()
  expect(row()).toBeUndefined()
  expect(router.back).not.toHaveBeenCalled()
  expect(view.getByTestId("personal-event-form-error")).toHaveTextContent(
    "Could not save the event.",
  )
  expect(view.getByTestId("personal-event-title-input")).toHaveProp(
    "value",
    "Dentist, bring the x-ray",
  )
})
