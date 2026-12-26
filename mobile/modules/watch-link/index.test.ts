import Constants from "expo-constants"

import {
  addWatchSendFailureListener,
  addWatchStateListener,
  addWatchStepsListener,
  getWatchState,
  getWatchSteps,
  sendToWatch,
} from "./index"

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: {} } },
}))

const setCapability = (value: string | undefined) => {
  Constants.expoConfig!.extra = { backendEnvironmentCapability: value }
}

const listeners = new Map<string, (event: unknown) => void>()
const native = {
  getState: jest.fn(),
  send: jest.fn(),
  getSteps: jest.fn(),
  addListener: jest.fn((event: string, listener: (e: unknown) => void) => {
    listeners.set(event, listener)
    return { remove: () => listeners.delete(event) }
  }),
}

const setNativeModule = (module: object | undefined) => {
  const { expo } = globalThis as unknown as {
    expo: { modules: Record<string, object | undefined> }
  }
  expo.modules.WatchLink = module
}

beforeEach(() => {
  jest.clearAllMocks()
  listeners.clear()
  setCapability("preview")
  setNativeModule(native)
})

it("answers without a native module, as on Android", async () => {
  setNativeModule(undefined)
  expect(await getWatchState()).toEqual({
    isSettled: true,
    isPaired: false,
    isAppInstalled: false,
    isWidgetOnFace: false,
    isReachable: false,
    keptRevision: null,
    faceUpdatesLeft: 0,
  })
  expect(await sendToWatch("{}", { wakesFace: true })).toEqual({
    status: "noWatch",
    bytes: 0,
    sentBy: [],
    failures: [],
  })
  expect(await getWatchSteps()).toBeNull()
  for (const add of [
    addWatchStateListener,
    addWatchSendFailureListener,
    addWatchStepsListener,
  ])
    add(jest.fn()).remove()
})

it("gives the revision that the watch holds in a production build too", async () => {
  setCapability("production")
  native.getState.mockResolvedValue({ keptRevision: 1_798_000_000_000 })
  expect((await getWatchState()).keptRevision).toBe(1_798_000_000_000)
  const listener = jest.fn()
  addWatchStateListener(listener)
  listeners.get("onStateChange")!({ keptRevision: null })
  expect(listener).toHaveBeenCalledWith({ keptRevision: null })
})

it("gives the document as it is, and the answer as it is", async () => {
  const result = { status: "sent", bytes: 3, sentBy: ["context"], failures: [] }
  native.send.mockResolvedValue(result)
  expect(await sendToWatch('{"é":1}', { wakesFace: false })).toBe(result)
  expect(native.send).toHaveBeenCalledWith('{"é":1}', false)
})

it("never fails when the bridge does, and never says why", async () => {
  const refused = new Error('Cannot read the argument {"title":"Maths"}')
  native.send.mockRejectedValue(refused)
  native.getState.mockRejectedValue(refused)
  native.getSteps.mockRejectedValue(refused)
  expect(await sendToWatch('{"title":"Maths"}', { wakesFace: true })).toEqual({
    status: "failed",
    bytes: 0,
    sentBy: [],
    failures: [],
  })
  // Not settled: this is not the answer of an iPhone without a watch.
  expect(await getWatchState()).toEqual({
    isSettled: false,
    isPaired: false,
    isAppInstalled: false,
    isWidgetOnFace: false,
    isReachable: false,
    keptRevision: null,
    faceUpdatesLeft: 0,
  })
  expect(await getWatchSteps()).toBeNull()
})

it("tells each change until it is removed", () => {
  const listener = jest.fn()
  const subscription = addWatchStateListener(listener)
  listeners.get("onStateChange")!({ isPaired: true })
  expect(listener).toHaveBeenCalledWith({ isPaired: true })
  subscription.remove()
  expect(listeners.size).toBe(0)
})

it("receives the steps of the watch in a test build", async () => {
  native.getSteps.mockResolvedValue("stored")
  expect(await getWatchSteps()).toBe("stored")
  const listener = jest.fn()
  addWatchStepsListener(listener)
  listeners.get("onSteps")!({ steps: "drawn" })
  expect(listener).toHaveBeenCalledWith("drawn")
})

it.each(["production", undefined])(
  "receives no steps when the build is %s",
  async (capability) => {
    setCapability(capability)
    expect(await getWatchSteps()).toBeNull()
    addWatchStepsListener(jest.fn())
    expect(native.getSteps).not.toHaveBeenCalled()
    expect(native.addListener).not.toHaveBeenCalled()
  },
)
