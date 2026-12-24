/** @jest-environment ./jest/node-environment.js */

import { act, fireEvent, render, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"

import { calendarEvents, db, subjectOverrides, writeSyncOperations } from "@/db"
import { saveSubjectOverride } from "@/features/subject-customization/data"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow } from "@/test-support/task-database"

import { SubjectEditorScreen } from "./subject-editor-screen"

// Case 38, on the real editor and a real database: a subject is open when another
// device changes it.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ key: "mat101" }),
  router: { back: jest.fn(), push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

it("keeps what is typed, and saves only what the student changed", async () => {
  db.insert(calendarEvents)
    .values(classRow({ uid: "C-1", title: "MAT101" }))
    .run()
  await saveSubjectOverride({
    key: "mat101",
    rawTitle: "MAT101",
    customTitle: "Maths",
    note: "Room 3",
  })
  const view = await render(<SubjectEditorScreen />)
  await waitFor(() => view.getByTestId("subject-editor-note-input"))
  const note = () => view.getByTestId("subject-editor-note-input")
  await act(async () => {
    fireEvent.changeText(note(), "Room 4")
  })

  await act(async () => {
    writeSyncOperations([
      {
        do: "put",
        kind: "subject",
        record: "mat101",
        fields: { title: "Algebra", emoji: "📐", note: "Room 5", hidden: true },
      },
    ])
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
  expect(note()).toHaveProp("value", "Room 4")

  await act(async () => {
    fireEvent.press(view.getByTestId("toolbar-button-checkmark"))
  })
  expect(router.back).toHaveBeenCalled()
  expect(db.select().from(subjectOverrides).get()).toMatchObject({
    normalizedKey: "mat101",
    rawTitle: "MAT101",
    customTitle: "Algebra",
    emoji: "📐",
    note: "Room 4",
    hidden: true,
  })
})
