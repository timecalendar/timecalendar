/** @jest-environment ./jest/node-environment.js */

import { act, renderHook, waitFor } from "@testing-library/react-native"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { useSubjectOverrides, useSubjectOverrideSnapshot } from "./hooks"
import { saveSubjectOverride } from "./repository"

jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => clearAppDatabase(database))

describe("shared subject_overrides store", () => {
  it("runs one SQLite query across mounted consumers and shares map identity", async () => {
    await saveSubjectOverride({
      key: "inf3042",
      rawTitle: "INF3042",
      customTitle: "Algorithmique",
    })

    const reads: string[] = []
    database.onExecute = (sql) => {
      if (sql.includes('from "subject_overrides"')) reads.push(sql)
    }

    const { result, unmount } = await renderHook(() => ({
      first: useSubjectOverrideSnapshot(),
      second: useSubjectOverrideSnapshot(),
      state: useSubjectOverrides(),
    }))

    expect(reads).toHaveLength(1)
    expect(result.current.first).toBe(result.current.second)
    expect(result.current.first.map.get("inf3042")?.customTitle).toBe(
      "Algorithmique",
    )
    expect(result.current.state.overrides).toHaveLength(1)

    reads.length = 0
    await act(async () => {
      await saveSubjectOverride({
        key: "mat101",
        rawTitle: "MAT101",
        customTitle: "Analyse",
      })
    })
    await waitFor(() =>
      expect(result.current.first.map.get("mat101")?.customTitle).toBe(
        "Analyse",
      ),
    )
    expect(result.current.first).toBe(result.current.second)
    await unmount()
  })

  it("drops cached state after unmount so a cleared database reads fresh", async () => {
    await saveSubjectOverride({
      key: "inf3042",
      rawTitle: "INF3042",
      customTitle: "Algorithmique",
    })
    const first = await renderHook(() => useSubjectOverrideSnapshot())
    expect(first.result.current.map.size).toBe(1)
    await first.unmount()

    clearAppDatabase(database)
    const second = await renderHook(() => useSubjectOverrideSnapshot())
    expect(second.result.current.map.size).toBe(0)
    await second.unmount()
  })
})
