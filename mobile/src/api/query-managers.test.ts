import { focusManager, onlineManager } from "@tanstack/react-query"
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network"
import { AppState, type AppStateStatus } from "react-native"

import {
  installQueryManagers,
  isOnline,
  type NetworkStateLike,
  startQueryManagers,
} from "./query-managers"

jest.mock("expo-network", () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
  getNetworkStateAsync: jest.fn(() =>
    Promise.resolve({ isConnected: true, isInternetReachable: true }),
  ),
}))

function fakeDeps(initial: NetworkStateLike) {
  let networkListener: ((state: NetworkStateLike) => void) | undefined
  let appStateListener: ((state: string) => void) | undefined
  const removeNetwork = jest.fn()
  const removeAppState = jest.fn()
  return {
    deps: {
      addNetworkListener: (listener: (state: NetworkStateLike) => void) => {
        networkListener = listener
        return { remove: removeNetwork }
      },
      getNetworkState: jest.fn(() => Promise.resolve(initial)),
      addAppStateListener: (listener: (state: string) => void) => {
        appStateListener = listener
        return { remove: removeAppState }
      },
    },
    emitNetwork: (state: NetworkStateLike) => networkListener?.(state),
    emitAppState: (state: AppStateStatus) => appStateListener?.(state),
    removeNetwork,
    removeAppState,
  }
}

const flush = () => new Promise((resolve) => setImmediate(resolve))

describe("isOnline", () => {
  it("is online unless the OS reports disconnected or unreachable", () => {
    expect(isOnline({ isConnected: true, isInternetReachable: true })).toBe(
      true,
    )
    expect(isOnline({ isConnected: null, isInternetReachable: null })).toBe(
      true,
    )
    expect(isOnline({})).toBe(true)
    expect(isOnline({ isConnected: false })).toBe(false)
    expect(isOnline({ isConnected: true, isInternetReachable: false })).toBe(
      false,
    )
  })
})

describe("installQueryManagers", () => {
  afterEach(() => {
    onlineManager.setOnline(true)
    focusManager.setFocused(undefined)
  })

  it("drives onlineManager from the initial read and reachability changes", async () => {
    const fake = fakeDeps({ isConnected: false })
    installQueryManagers(fake.deps)
    await flush()
    expect(onlineManager.isOnline()).toBe(false)

    fake.emitNetwork({ isConnected: true, isInternetReachable: true })
    expect(onlineManager.isOnline()).toBe(true)

    fake.emitNetwork({ isConnected: true, isInternetReachable: false })
    expect(onlineManager.isOnline()).toBe(false)
  })

  it("survives a failing initial network read", async () => {
    const fake = fakeDeps({})
    fake.deps.getNetworkState.mockRejectedValueOnce(new Error("no module"))
    installQueryManagers(fake.deps)
    await flush()
    expect(onlineManager.isOnline()).toBe(true)
  })

  it("drives focusManager from AppState", () => {
    const fake = fakeDeps({})
    installQueryManagers(fake.deps)

    fake.emitAppState("background")
    expect(focusManager.isFocused()).toBe(false)
    fake.emitAppState("active")
    expect(focusManager.isFocused()).toBe(true)
  })

  it("releases the previous subscriptions when replaced", () => {
    const first = fakeDeps({})
    installQueryManagers(first.deps)
    installQueryManagers(fakeDeps({}).deps)

    expect(first.removeNetwork).toHaveBeenCalledTimes(1)
    expect(first.removeAppState).toHaveBeenCalledTimes(1)
  })
})

describe("startQueryManagers", () => {
  it("binds expo-network and AppState exactly once", () => {
    const addAppState = jest.spyOn(AppState, "addEventListener")

    startQueryManagers()
    startQueryManagers()

    expect(addNetworkStateListener).toHaveBeenCalledTimes(1)
    expect(getNetworkStateAsync).toHaveBeenCalledTimes(1)
    expect(addAppState).toHaveBeenCalledWith("change", expect.any(Function))
    expect(addAppState).toHaveBeenCalledTimes(1)
  })
})
