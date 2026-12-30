/** @jest-environment ./jest/node-environment.js */

import { act, render, renderHook, waitFor } from "@testing-library/react-native"
import { createElement, Fragment, useLayoutEffect } from "react"

import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { insertCalendars } from "@/test-support/task-database"

import { useUserCalendarsSnapshot } from "./hooks"
import { remove } from "./repository"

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

describe("shared user_calendars store", () => {
  it("runs one SQLite query across mounted consumers and shares snapshot identity", async () => {
    insertCalendars("cal-1", "cal-2")
    const queries: string[] = []
    database.onExecute = (sql) => {
      if (sql.includes('"user_calendars"')) queries.push(sql)
    }

    const { result, unmount } = await renderHook(() => ({
      first: useUserCalendarsSnapshot(),
      second: useUserCalendarsSnapshot(),
      third: useUserCalendarsSnapshot(),
    }))

    expect(queries).toHaveLength(1)
    expect(result.current.first).toBe(result.current.second)
    expect(result.current.second).toBe(result.current.third)
    expect(result.current.first.calendars.map((c) => c.id)).toEqual([
      "cal-1",
      "cal-2",
    ])

    queries.length = 0
    await act(async () => {
      await remove("cal-2")
    })
    await waitFor(() =>
      expect(result.current.first.calendars.map((c) => c.id)).toEqual([
        "cal-1",
      ]),
    )
    expect(result.current.first).toBe(result.current.third)
    await unmount()
  })

  it("drops cached state after unmount so a cleared database reads fresh", async () => {
    insertCalendars("cal-only")
    const first = await renderHook(() => useUserCalendarsSnapshot())
    expect(first.result.current.calendars.map((c) => c.id)).toEqual([
      "cal-only",
    ])
    await first.unmount()

    clearAppDatabase(database)
    const second = await renderHook(() => useUserCalendarsSnapshot())
    expect(second.result.current.calendars).toEqual([])
    await second.unmount()
  })

  it("observes a write between the initial render read and commit subscription", async () => {
    insertCalendars("cal-1")
    let wrote = false
    const seenA: string[][] = []
    const seenB: string[][] = []

    function Consumer({ out }: { out: string[][] }) {
      const { calendars } = useUserCalendarsSnapshot()
      out.push(calendars.map((c) => c.id))
      return null
    }

    function WriteBeforeSubscribe() {
      useLayoutEffect(() => {
        if (wrote) return
        wrote = true
        insertCalendars("cal-2")
      }, [])
      return null
    }

    const view = await render(
      createElement(
        Fragment,
        null,
        createElement(Consumer, { out: seenA }),
        createElement(Consumer, { out: seenB }),
        createElement(WriteBeforeSubscribe),
      ),
    )

    expect(seenA[0]).toEqual(["cal-1"])
    await waitFor(() => {
      expect(seenA.at(-1)).toEqual(["cal-1", "cal-2"])
      expect(seenB.at(-1)).toEqual(["cal-1", "cal-2"])
    })
    await view.unmount()
  })
})
