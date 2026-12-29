import { fireEvent, waitFor } from "@testing-library/react-native"
import { router } from "expo-router"
import { renderRouter, screen } from "expo-router/testing-library"
import { openAuthSessionAsync } from "expo-web-browser"
import path from "node:path"
import { act } from "react"
import type { ReactElement } from "react"
import { Text } from "react-native"

import { queryClient } from "@/api/query-client"
import { touchesOfApp } from "@/features/calendar/data"
import { CHANGELOG_VERSION } from "@/features/changelog/data"
import {
  getChangelogSeenVersion,
  setChangelogSeenVersion,
} from "@/features/changelog/store"
import { setThemePreference, SETTINGS_KEYS } from "@/features/settings/prefs"
import { SettingsScreen } from "@/features/settings/ui"
import i18n from "@/i18n"
import { remove, STORAGE_KEYS } from "@/storage"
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

/** The titles in the native bars, as a student reads them. */
const titles = () =>
  screen.container
    .queryAll(({ type }) => type === "RNSScreenStackHeaderConfig")
    .filter(({ props }) => !props.hidden)
    .map(({ props }) => props.title as unknown)

const requests: string[] = []
/** The server answers nothing before this is resolved. */
let answers = Promise.resolve()
/** Any login server: this build may use another one than the test expects. */
const isLoginServer = (url: string) => url.includes("/realms/")
const isAccountData = (url: string) => /account|sync/.test(url)

beforeEach(() => {
  requests.length = 0
  answers = Promise.resolve()
  // A phone that never heard from our server.
  queryClient.clear()
  remove(STORAGE_KEYS.clientConfiguration)
  // The router names each route of the layout that this test leaves out.
  jest.spyOn(console, "warn").mockImplementation(() => undefined)
  jest.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const address = String(url)
    requests.push(address)
    await answers
    const body = address.endsWith("/client-configuration")
      ? {
          sync: { enabled: true, minimumVersion: null },
          signIn: { offered: true, minimumVersion: null },
          newAccounts: { enabled: true },
          repeat: { offered: false, minimumVersion: null },
        }
      : []
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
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
  // A finger anywhere in the app makes the hidden Calendar wait.
  expect(
    screen.container.queryAll(({ props }) =>
      Object.entries(touchesOfApp).every(
        ([name, note]) => props[name] === note,
      ),
    ),
  ).not.toEqual([])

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

it("never shows the name of a route as the title of a page", async () => {
  let answer = () => {}
  answers = new Promise((resolve) => (answer = resolve))
  await renderRouter(
    {
      _layout: readRoute("_layout.tsx"),
      "(tabs)/index": () => <Text>home</Text>,
      "account/index": readRoute("account/index.tsx"),
    },
    { initialUrl: "/" },
  )
  await waitFor(() => expect(screen.getByText("home")).toBeOnTheScreen())

  await act(async () => router.push("/account"))
  // The route waits for the server, so its screen has not set a title yet.
  expect(screen).toHavePathname("/account")
  expect(screen.queryByTestId("account-signed-out")).toBeNull()
  expect(titles()).toEqual([""])

  await act(async () => answer())
  await waitFor(() =>
    expect(screen.getByTestId("account-signed-out")).toBeOnTheScreen(),
  )
  expect(titles()).toEqual([i18n.t("account.title")])
})

// iOS asks the page under a sheet, so the pages need it as much as the sheets.
it("gives each page and each sheet the status bar of the theme", async () => {
  /** Of the pages in the root stack, from the bottom. A sheet is a "modal" one. */
  const styles = () =>
    screen.container
      .queryAll(({ type }) => /^RNS(Modal)?Screen$/u.test(type))
      .map(({ props }) => props.statusBarStyle as unknown)
  setThemePreference("dark")
  try {
    await renderRouter(
      {
        _layout: readRoute("_layout.tsx"),
        "(tabs)/index": () => <Text>home</Text>,
        "personal-event-form": () => <Text>form</Text>,
      },
      { initialUrl: "/" },
    )
    await waitFor(() => expect(screen.getByText("home")).toBeOnTheScreen())
    await act(async () => router.push("/personal-event-form"))
    await waitFor(() => expect(screen.getByText("form")).toBeOnTheScreen())
    expect(styles()).toEqual(["light", "light"])

    await act(async () => setThemePreference("light"))
    expect(styles()).toEqual(["dark", "dark"])
  } finally {
    await act(async () => remove(SETTINGS_KEYS.theme))
  }
})

// An iPhone builds a sheet again when its bar goes away. The first copy then counted as
// read, and the second closed itself: a student saw it for one second.
it("keeps what's new open until the student continues", async () => {
  setChangelogSeenVersion(2)
  await renderRouter(
    {
      _layout: readRoute("_layout.tsx"),
      "(tabs)/index": () => <Text>home</Text>,
      "changelog-sheet": readRoute("changelog-sheet.tsx"),
    },
    { initialUrl: "/" },
  )
  await waitFor(() => expect(screen.getByText("home")).toBeOnTheScreen())
  await act(async () => router.push("/changelog-sheet"))

  expect(screen).toHavePathname("/changelog-sheet")
  expect(
    screen.getByText(i18n.t("changelog.item.design.title")),
  ).toBeOnTheScreen()
  expect(getChangelogSeenVersion()).toBe(2)
  // It has no bar.
  expect(titles()).toEqual([])

  await fireEvent.press(screen.getByTestId("changelog-continue"))
  expect(screen).toHavePathname("/")
  expect(getChangelogSeenVersion()).toBe(CHANGELOG_VERSION)
})
