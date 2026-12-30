import { act, render } from "@testing-library/react-native"
import { hideAsync, setOptions } from "expo-splash-screen"
import { AccessibilityInfo } from "react-native"

import {
  resetReduceMotionPrefetchForTests,
  startReduceMotionPrefetchForTests,
} from "./reduce-motion"
import { SPLASH_FADE_MS, SplashScreen } from "./splash-screen"

// expo-splash-screen and the reduced-motion read are mocked suite-wide in
// jest/setup-splash.ts; reduced motion is overridden per case below.

const mockUseAppReady = jest.fn<boolean, []>()
jest.mock("./use-app-ready", () => ({
  useAppReady: () => mockUseAppReady(),
}))

const isReduceMotionEnabled = jest.spyOn(
  AccessibilityInfo,
  "isReduceMotionEnabled",
)

async function flushMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve()
  }
}

beforeEach(() => {
  resetReduceMotionPrefetchForTests()
  mockUseAppReady.mockReturnValue(true)
})

afterEach(() => {
  jest.mocked(hideAsync).mockClear()
  jest.mocked(setOptions).mockClear()
  isReduceMotionEnabled.mockReset().mockResolvedValue(false)
})

describe("SplashScreen", () => {
  it("renders no JS overlay over the app", async () => {
    const view = await render(<SplashScreen />)
    expect(view.toJSON()).toBeNull()
  })

  it("keeps the native splash up while startup is not ready", async () => {
    mockUseAppReady.mockReturnValue(false)
    await render(<SplashScreen />)
    await act(async () => {
      await flushMicrotasks()
    })
    expect(hideAsync).not.toHaveBeenCalled()
  })

  it("fades the native splash out once ready when motion is allowed", async () => {
    isReduceMotionEnabled.mockResolvedValueOnce(false)
    await render(<SplashScreen />)
    await act(async () => {
      await flushMicrotasks()
    })
    expect(setOptions).toHaveBeenCalledWith({
      duration: SPLASH_FADE_MS,
      fade: true,
    })
    expect(hideAsync).toHaveBeenCalledTimes(1)
  })

  it("hides without animation under reduced motion", async () => {
    isReduceMotionEnabled.mockResolvedValueOnce(true)
    await render(<SplashScreen />)
    await act(async () => {
      await flushMicrotasks()
    })
    expect(setOptions).toHaveBeenCalledWith({ duration: 0, fade: false })
    expect(hideAsync).toHaveBeenCalledTimes(1)
  })

  // Regression (G3-C2): a rejected read must still release the splash.
  it("still hides when the reduced-motion read rejects", async () => {
    isReduceMotionEnabled.mockRejectedValueOnce(new Error("unavailable"))
    await render(<SplashScreen />)
    await act(async () => {
      await flushMicrotasks()
    })
    expect(setOptions).toHaveBeenCalledWith({ duration: 0, fade: false })
    expect(hideAsync).toHaveBeenCalledTimes(1)
  })

  it("pre-starts the reduced-motion read at module load and reuses it on mount", async () => {
    // Verify module evaluation itself kicks off the native bridge read before
    // any component mounts, and consuming it does not issue a second read.
    isReduceMotionEnabled.mockClear()
    isReduceMotionEnabled.mockResolvedValueOnce(true)
    let isolatedConsume!: () => Promise<boolean>
    jest.isolateModules(() => {
      isolatedConsume =
        jest.requireActual<typeof import("./reduce-motion")>(
          "./reduce-motion",
        ).consumeReduceMotionPreference
    })
    expect(isReduceMotionEnabled).toHaveBeenCalledTimes(1)
    await expect(isolatedConsume()).resolves.toBe(true)
    expect(isReduceMotionEnabled).toHaveBeenCalledTimes(1)

    // Verify <SplashScreen /> reuses a pre-started promise without re-reading.
    isReduceMotionEnabled.mockClear()
    isReduceMotionEnabled.mockResolvedValueOnce(true)
    startReduceMotionPrefetchForTests()
    expect(isReduceMotionEnabled).toHaveBeenCalledTimes(1)

    await render(<SplashScreen />)
    await act(async () => {
      await flushMicrotasks()
    })

    expect(isReduceMotionEnabled).toHaveBeenCalledTimes(1)
    expect(setOptions).toHaveBeenCalledWith({ duration: 0, fade: false })
    expect(hideAsync).toHaveBeenCalledTimes(1)
  })
})
