/** @jest-environment ./jest/node-environment.js */

import { fireEvent, waitFor } from "@testing-library/react-native"
import type { NotificationResponse } from "expo-notifications"
import { router } from "expo-router"
import {
  renderRouter,
  type RenderRouterResult,
  screen,
} from "expo-router/testing-library"
import path from "node:path"
import { act, type ReactElement } from "react"
import { Alert, Text } from "react-native"

import { queryClient } from "@/api/query-client"
import i18n from "@/i18n"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { usePlatform } from "@/test-support/platform"
import { type FormView, repeatOn, turnSwitch } from "@/test-support/repeat-form"
import { linesShown } from "@/test-support/series-requests"
import { saveEvents } from "@/test-support/task-database"
import { DENTIST } from "@/test-support/weekly-series"

// The student types an event, a reminder opens the details of another one over the form,
// and "Edit" opens a second form. The whole app, with its real routes and screens.

let mockTap: (response: NotificationResponse) => void = () => {}
jest.mock("expo-secure-store", () => ({
  getItemAsync: () => Promise.resolve(null),
  setItemAsync: () => Promise.resolve(),
  deleteItemAsync: () => Promise.resolve(),
}))
jest.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }))
jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-network", () => ({
  addNetworkStateListener: () => ({ remove() {} }),
  getNetworkStateAsync: () => Promise.resolve({ isConnected: true }),
}))
jest.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  addNotificationResponseReceivedListener: (tap: typeof mockTap) => {
    // Each feature listens for its own.
    const before = mockTap
    mockTap = (response) => {
      before(response)
      tap(response)
    }
    return { remove() {} }
  },
  setNotificationHandler: () => undefined,
  setNotificationChannelAsync: () => Promise.resolve(null),
  getLastNotificationResponseAsync: () => Promise.resolve(null),
  getAllScheduledNotificationsAsync: () => Promise.resolve([]),
}))
jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))

const FORM = "personal-event-form"
const DETAILS = "event-details/[uid]"
const TITLE = "personal-event-title-input"

const readRoute = (file: string) =>
  jest.requireActual<{ default: () => ReactElement | null }>(
    path.join(__dirname, "../../../app", file),
  )

const alert = jest.spyOn(Alert, "alert")
let database: NodeExpoDatabase

beforeAll(async () => {
  await i18n.changeLanguage("en")
  database = await migrateAppDatabase()
})
beforeEach(() => {
  clearAppDatabase(database)
  queryClient.clear()
  turnSwitch(true)
  mockTap = () => {}
  alert.mockReset()
  // The router names each route of the layout that this test leaves out.
  jest.spyOn(console, "warn").mockImplementation(() => undefined)
  jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(() => Promise.reject(new Error("offline")))
  saveEvents({ rows: [DENTIST], marks: [] })
})

// What it keeps for a while would keep Jest awake.
afterEach(() => queryClient.clear())

type Routes = { name: string; state?: { routes: Routes } }[]
let app: RenderRouterResult
/** The screens of the root, from the bottom, without the tabs. */
const sheets = () => {
  const { routes } = app.getRouterState() as unknown as {
    routes: Routes
  }
  return (routes[0]?.state?.routes ?? []).slice(1).map(({ name }) => name)
}
const view = () => screen as unknown as FormView
const title = () => screen.getByTestId(TITLE)
/** What the alert of the system would do for that button. */
const answer = (button: number) =>
  act(async () => alert.mock.lastCall?.[2]?.[button]?.onPress?.())

const REMINDER = {
  notification: {
    date: 1_765_695_000_000,
    request: {
      identifier: "tc-class-reminder:event:dentist",
      content: {
        data: {
          source: "tc-class-reminder",
          target: { kind: "event", uid: DENTIST.uid },
        },
      },
    },
  },
} as unknown as NotificationResponse

describe.each(["ios", "android"] as const)("on %s", (os) => {
  usePlatform(os)
  const form = repeatOn(os)

  /** A button of the bar that is on top. Those of an iPhone are not views. */
  async function pressInTheBar(testID: string, label: string) {
    if (os === "android") return fireEvent.press(screen.getByTestId(testID))
    type Button = { accessibilityLabel?: string; buttonId: string }
    const buttonsOf = (props: Record<string, unknown>) =>
      ["headerLeftBarButtonItems", "headerRightBarButtonItems"].flatMap(
        (side) => (props[side] ?? []) as Button[],
      )
    const isWanted = (button: Button) => button.accessibilityLabel === label
    const bar = screen.container
      .queryAll(({ type }) => type === "RNSScreenStackHeaderConfig")
      .findLast(({ props }) => buttonsOf(props).some(isWanted))
    if (!bar) throw new Error(`No button ${label}`)
    const { buttonId } = buttonsOf(bar.props).find(isWanted)!
    await fireEvent(bar, "pressHeaderBarButtonItem", {
      nativeEvent: { buttonId },
    })
  }
  const cancel = () => pressInTheBar("personal-event-cancel", "Cancel")

  async function openSecondForm() {
    app = await renderRouter(
      {
        _layout: readRoute("_layout.tsx"),
        "(tabs)/index": () => <Text>home</Text>,
        "event-details/[uid]": readRoute("event-details/[uid].tsx"),
        "personal-event-form/_layout": readRoute(
          "personal-event-form/_layout.tsx",
        ),
        "personal-event-form/index": readRoute("personal-event-form/index.tsx"),
      },
      { initialUrl: "/" },
    )
    jest.useRealTimers()
    await waitFor(() => screen.getByText("home"))
    await act(async () => router.push(`/${FORM}?prefillDay=2030-10-17`))
    await waitFor(title)
    await fireEvent.changeText(title(), "Physics")
    await form.pick(view(), "day")

    await act(async () => mockTap(REMINDER))
    await waitFor(() => screen.getByTestId("event-details-hero"))
    await pressInTheBar(
      "event-details-edit",
      i18n.t("eventDetails.edit.actionLabel"),
    )
    await waitFor(() => expect(title()).toHaveProp("value", "Dentist"))
    expect(sheets()).toEqual([FORM, DETAILS, FORM])
  }

  /** The first form has all that was typed, and asks before it loses it. */
  async function keepsTheFirstForm() {
    while (sheets().length > 1) await act(async () => router.back())
    expect(sheets()).toEqual([FORM])
    expect(title()).toHaveProp("value", "Physics")
    form.says(view(), "Every day")
    alert.mockClear()
    await cancel()
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert.mock.lastCall?.[0]).toBe("Discard changes?")
    expect(sheets()).toEqual([FORM])
    await answer(0)
    expect(title()).toHaveProp("value", "Physics")
  }

  it("closes alone when nothing was changed", async () => {
    await openSecondForm()
    await cancel()
    expect(alert).not.toHaveBeenCalled()
    expect(sheets()).toEqual([FORM, DETAILS])
    await keepsTheFirstForm()
    expect(linesShown()).toEqual(["10-27 Dentist"])
  })

  it("asks for its own changes, and closes alone", async () => {
    await openSecondForm()
    await fireEvent.changeText(title(), "Doctor")
    await cancel()
    expect(alert).toHaveBeenCalledTimes(1)
    expect(sheets()).toEqual([FORM, DETAILS, FORM])
    await answer(1)
    expect(sheets()).toEqual([FORM, DETAILS])
    await keepsTheFirstForm()
  })

  it("saves its own event, and closes alone", async () => {
    await openSecondForm()
    await fireEvent.changeText(title(), "Doctor")
    await pressInTheBar("personal-event-save", "Save")
    await waitFor(() => expect(sheets()).toEqual([FORM, DETAILS]))
    expect(linesShown()).toEqual(["10-27 Doctor"])
    await keepsTheFirstForm()
  })

  it("closes with the details of what it deleted, and no more", async () => {
    await openSecondForm()
    await fireEvent.press(screen.getByTestId("personal-event-delete"))
    await act(() => new Promise((resolve) => setTimeout(resolve, 510)))
    await answer(1)
    await waitFor(() => expect(sheets()).toEqual([FORM]))
    expect(linesShown()).toEqual([])
    await keepsTheFirstForm()
  })
})
