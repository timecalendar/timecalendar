import { fireEvent, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"
import { renderRouter, screen } from "expo-router/testing-library"
import { openAuthSessionAsync } from "expo-web-browser"
import path from "node:path"
import { act } from "react"
import type { ReactElement } from "react"
import { Text } from "react-native"

import { SettingsScreen } from "@/features/settings/ui"
import { secureItems, secureStoreMock } from "@/test-support/login-server"

// The whole app as a student starts it: the real root layout with everything it runs,
// Settings and the account screen. Every request of the app is recorded.

jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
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
  addNotificationResponseReceivedListener: () => ({ remove() {} }),
  setNotificationHandler: () => undefined,
  setNotificationChannelAsync: () => Promise.resolve(null),
  getLastNotificationResponseAsync: () => Promise.resolve(null),
  getAllScheduledNotificationsAsync: () => Promise.resolve([]),
}))
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: jest.fn(() => Promise.resolve({ type: "cancel" })),
}))
jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))

const readRoute = (file: string) =>
  jest.requireActual<{ default: () => ReactElement | null }>(
    path.join(__dirname, "../../app", file),
  ).default

const requests: string[] = []
/** Any login server: this build may use another one than the test expects. */
const isLoginServer = (url: string) => url.includes("/realms/")
const isAccountData = (url: string) => /account|sync/.test(url)

beforeEach(() => {
  requests.length = 0
  // The router names each route of the layout that this test leaves out.
  jest.spyOn(console, "warn").mockImplementation(() => undefined)
  jest.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const address = String(url)
    requests.push(address)
    const body = address.endsWith("/client-configuration")
      ? {
          sync: { enabled: true, minimumVersion: null },
          signIn: { offered: true, minimumVersion: null },
          newAccounts: { enabled: true },
          repeat: { offered: false, minimumVersion: null },
        }
      : []
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
  })
})

it("contacts the login server after a tap on a sign-in button, never before", async () => {
  await renderRouter(
    {
      _layout: readRoute("_layout.tsx"),
      "(tabs)/index": () => <Text>home</Text>,
      settings: SettingsScreen,
      "account/index": readRoute("account/index.tsx"),
    },
    { initialUrl: "/" },
  )
  await waitFor(() => expect(screen.getByText("home")).toBeOnTheScreen())

  await act(async () => router.push("/settings" as never))
  await waitFor(() =>
    expect(screen.getByTestId("settings-account")).toBeOnTheScreen(),
  )
  await act(async () => router.push("/account"))
  await waitFor(() =>
    expect(screen.getByTestId("account-signed-out")).toBeOnTheScreen(),
  )

  // The app did talk to its own server, so the record works.
  expect(requests).not.toEqual([])
  expect(requests.filter(isLoginServer)).toEqual([])
  expect(requests.filter(isAccountData)).toEqual([])
  expect(openAuthSessionAsync).not.toHaveBeenCalled()
  expect(secureStoreMock.setItemAsync).not.toHaveBeenCalled()

  await fireEvent.press(screen.getByTestId("account-sign-in-google"))
  await waitFor(() => expect(openAuthSessionAsync).toHaveBeenCalled())
  expect(requests.filter(isLoginServer)).toHaveLength(1)
  expect(requests.filter(isAccountData)).toEqual([])
  expect([...secureItems.keys()]).toEqual(["phoneSession.signIn"])
})
