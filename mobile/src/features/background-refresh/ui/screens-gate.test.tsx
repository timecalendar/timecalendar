import { act, render, screen } from "@testing-library/react-native"
import { preventAutoHideAsync } from "expo-splash-screen"
import type { ComponentType, PropsWithChildren } from "react"
import { AppRegistry, AppState, Platform, Text, View } from "react-native"

import {
  isInBackground,
  recordBackgroundStep,
  startedByMessage,
} from "@/features/background-refresh/data/native-bridge"

import { holdScreensAfterMessage } from "./screens-gate"

jest.mock("@/features/background-refresh/data/native-bridge", () => ({
  isInBackground: jest.fn(),
  recordBackgroundStep: jest.fn(),
  startedByMessage: jest.fn(),
}))

type Provider = () => ComponentType<PropsWithChildren>

const setProvider = jest
  .spyOn(AppRegistry, "setWrapperComponentProvider")
  .mockImplementation(() => undefined)
const listen = jest.spyOn(AppState, "addEventListener")
const screens = jest.fn(() => <Text>Screens</Text>)
const Router = () => screens()

const changeState = (state: "active" | "inactive") =>
  act(async () => {
    for (const [, listener] of listen.mock.calls) listener(state)
  })

const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms))

/** Mounts the root as React Native does: the view of the app, then the wrapper. */
async function mountRoot() {
  holdScreensAfterMessage()
  const Root = (setProvider.mock.lastCall![0] as unknown as Provider)()
  await render(
    <View>
      <Root>
        <Router />
      </Root>
    </View>,
  )
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  listen.mockReturnValue({ remove: jest.fn() } as never)
  jest.mocked(startedByMessage).mockReturnValue(true)
  jest.mocked(isInBackground).mockResolvedValue(true)
  AppState.currentState = "background"
})
afterEach(() => jest.useRealTimers())

const expectHeld = () => {
  expect(screens).not.toHaveBeenCalled()
  // Not even an empty view: expo-updates would take it for a screen that works.
  expect(screen.toJSON()).toBeNull()
}

describe("after a message that started the app", () => {
  it("shows nothing until the app is active, however long it takes", async () => {
    await mountRoot()
    await wait(10 * 60 * 1000)
    expectHeld()
    expect(preventAutoHideAsync).toHaveBeenCalled()

    await changeState("active")
    expect(screen.getByText("Screens")).toBeTruthy()
  })

  it("opens for good", async () => {
    await mountRoot()
    await changeState("active")
    await wait(5000)
    jest.mocked(isInBackground).mockClear()
    await changeState("inactive")
    await wait(5000)
    expect(screen.getByText("Screens")).toBeTruthy()
    expect(isInBackground).not.toHaveBeenCalled()
  })

  it("opens without an event when iOS says that the app left the background", async () => {
    await mountRoot()
    await wait(3000)
    expectHeld()
    jest.mocked(isInBackground).mockResolvedValue(false)
    await wait(1000)
    expect(screen.getByText("Screens")).toBeTruthy()
  })

  it("opens when iOS fails to say where the app is", async () => {
    jest.mocked(isInBackground).mockRejectedValue(new Error("no answer"))
    await mountRoot()
    await wait(0)
    expect(screen.getByText("Screens")).toBeTruthy()
  })

  it("opens when iOS never answers, and asks a few times only", async () => {
    jest.mocked(isInBackground).mockReturnValue(new Promise(() => undefined))
    await mountRoot()
    await wait(4000)
    expectHeld()
    await wait(1000)
    expect(screen.getByText("Screens")).toBeTruthy()
    await wait(60_000)
    expect(isInBackground).toHaveBeenCalledTimes(5)
  })

  it("stays closed when iOS answers late", async () => {
    jest
      .mocked(isInBackground)
      .mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(true), 3000)),
      )
    await mountRoot()
    await wait(60_000)
    expectHeld()
  })

  it.each([
    ["before it listened", 0],
    ["later", 1000],
  ])("opens when the app became active %s without an event", async (_, ms) => {
    jest.mocked(isInBackground).mockReturnValue(new Promise(() => undefined))
    if (ms === 0) AppState.currentState = "active"
    await mountRoot()
    if (ms > 0) expectHeld()
    AppState.currentState = "active"
    await wait(ms)
    expect(screen.getByText("Screens")).toBeTruthy()
  })
})

describe("in doubt, the screens open", () => {
  it.each([
    // An ordinary start reads "background" too, for a moment.
    ["no message", () => jest.mocked(startedByMessage).mockReturnValue(false)],
    [
      "a call that throws",
      () =>
        jest.mocked(startedByMessage).mockImplementation(() => {
          throw new Error("gone")
        }),
    ],
  ])("%s", async (_, given) => {
    given()
    await mountRoot()
    expect(screen.getByText("Screens")).toBeTruthy()
    expect(preventAutoHideAsync).not.toHaveBeenCalled()
  })

  it("a message that comes after the root mounted", async () => {
    jest.mocked(startedByMessage).mockReturnValue(false)
    await mountRoot()
    jest.mocked(startedByMessage).mockReturnValue(true)
    const Again = (setProvider.mock.lastCall![0] as unknown as Provider)()
    await screen.rerender(
      <Again>
        <Router />
      </Again>,
    )
    expect(screen.getByText("Screens")).toBeTruthy()
  })
})

it("writes in the record when it holds and when it opens, once", async () => {
  let answer!: (isAway: boolean) => void
  jest
    .mocked(isInBackground)
    .mockReturnValue(new Promise((resolve) => (answer = resolve)))
  await mountRoot()
  await changeState("active")
  answer(false)
  await changeState("active")
  expect(jest.mocked(recordBackgroundStep).mock.calls.flat()).toEqual([
    "screens held",
    "screens open",
  ])
})

it("is not there on Android", () => {
  const os = jest.replaceProperty(Platform, "OS", "android")
  holdScreensAfterMessage()
  expect(setProvider).not.toHaveBeenCalled()
  os.restore()
})
