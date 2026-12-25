/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"

import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { openPhone, ref } from "@/test-support/phone-and-server"
import { readTaskRows, screensToFollow } from "@/test-support/task-database"

import { HomeScreen } from "./home-screen"

// Home, its writes and a real database: with an account, each play of the undo of a
// deletion made a new task.

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useFocusEffect: jest.fn(),
}))
jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual("@/features/calendar/data"),
  useSyncCalendars: () => ({ sync: jest.fn(), isSyncing: false }),
}))

let database: NodeExpoDatabase
beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => clearAppDatabase(database))

const inHours = (hours: number) =>
  new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()

it("brings a deleted task back once when Undo is pressed twice", async () => {
  const phone = await openPhone()
  phone.edit(
    {
      do: "create",
      ...ref,
      fields: {
        title: "Dentist",
        color: "#112233",
        time: { startsAt: inHours(-1), endsAt: inHours(1) },
      },
    },
    {
      do: "create",
      kind: "task",
      record: "task-1",
      fields: { owner: { personalEvent: ref.record }, text: "Bring the card" },
    },
  )
  await phone.signIn()
  const view = await render(<HomeScreen />)
  await waitFor(() => view.getByText("Bring the card"))

  await fireEvent.press(
    view.getByTestId("tasks-hub-swipe-task-1-delete", {
      includeHiddenElements: true,
    }),
  )
  await act(screensToFollow)
  expect(readTaskRows().size).toBe(0)
  expect(view.queryByText("Bring the card")).toBeNull()

  // Before the screen is drawn again: the banner is still there for the second one.
  const button = view.getByTestId("home-tasks-undo-action")
  await act(async () => {
    await Promise.all([fireEvent.press(button), fireEvent.press(button)])
    await screensToFollow()
  })
  expect([...readTaskRows().values()]).toMatchObject([
    { content: "Bring the card" },
  ])
  expect(view.getAllByText("Bring the card")).toHaveLength(1)
  expect(view.queryByTestId("home-tasks-undo")).toBeNull()
  await phone.client.syncNow()
  expect(phone.describe(phone.readAccount())).toEqual([
    "event 1 Dentist",
    "task new Bring the card",
  ])
})
