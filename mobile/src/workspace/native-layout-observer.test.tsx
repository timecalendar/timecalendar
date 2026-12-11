import { act, fireEvent, render, screen } from "@testing-library/react-native"
import * as React from "react"
import type { ComponentType } from "react"
import { Dimensions, StyleSheet, View } from "react-native"

import type { NativeLayoutMetrics } from "@/theme"

import { NativeLayoutObserver as DefaultNativeLayoutObserver } from "./native-layout-observer"
import * as workspaceStore from "./store"

const { WorkspaceProvider, useWorkspaceLayout, useWorkspaceState } =
  workspaceStore

function loadObserverWithMocks(options: {
  readonly os: "ios" | "android"
  readonly requireOptionalNativeModule: jest.Mock
  readonly requireNativeView: jest.Mock
}): ComponentType {
  let Observer: ComponentType | null = null
  jest.isolateModules(() => {
    jest.doMock("react", () => React)
    jest.doMock("./store", () => workspaceStore)
    jest.doMock("react-native", () => ({
      Platform: { OS: options.os },
      StyleSheet,
    }))
    jest.doMock("expo", () => ({
      requireOptionalNativeModule: options.requireOptionalNativeModule,
      requireNativeView: options.requireNativeView,
    }))
    try {
      const observerModule = jest.requireActual<
        typeof import("./native-layout-observer")
      >("./native-layout-observer")
      Observer = observerModule.NativeLayoutObserver
    } finally {
      jest.dontMock("expo")
      jest.dontMock("react-native")
      jest.dontMock("./store")
      jest.dontMock("react")
    }
  })

  if (Observer === null) {
    throw new Error("Failed to load isolated NativeLayoutObserver")
  }
  return Observer
}

describe("NativeLayoutObserver", () => {
  it("renders null under default Jest runtime without native binaries", async () => {
    const { toJSON } = await render(
      <WorkspaceProvider>
        <DefaultNativeLayoutObserver />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
  })

  it("renders null gracefully when the native module is absent", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => null)
    const mockRequireNativeView = jest.fn()

    const NativeLayoutObserver = loadObserverWithMocks({
      os: "ios",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    const { toJSON } = await render(
      <WorkspaceProvider>
        <NativeLayoutObserver />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
    expect(mockRequireOptionalNativeModule).toHaveBeenCalledWith(
      "TimeCalendarLayoutMetrics",
    )
    expect(mockRequireNativeView).not.toHaveBeenCalled()
  })

  it("renders null gracefully when native lookup throws", async () => {
    const mockRequireOptionalNativeModule = jest.fn(() => {
      throw new Error("Native module unavailable")
    })
    const mockRequireNativeView = jest.fn()

    const NativeLayoutObserver = loadObserverWithMocks({
      os: "android",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    const { toJSON } = await render(
      <WorkspaceProvider>
        <NativeLayoutObserver />
      </WorkspaceProvider>,
    )

    expect(toJSON()).toBeNull()
    expect(mockRequireNativeView).not.toHaveBeenCalled()
  })

  it("forwards iOS LayoutMetrics events into WorkspaceProvider", async () => {
    Dimensions.set({
      window: { width: 626, height: 890, scale: 3, fontScale: 1 },
      screen: { width: 626, height: 890, scale: 3, fontScale: 1 },
    })

    const mockRequireOptionalNativeModule = jest.fn(() => ({}))
    const mockRequireNativeView = jest.fn(() => View)

    const NativeLayoutObserver = loadObserverWithMocks({
      os: "ios",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    let latestMetrics: NativeLayoutMetrics | null = null
    let latestVerticalBarEdge = "none"
    let latestBottomBarInset = 0

    function Probe() {
      const state = useWorkspaceState()
      const layout = useWorkspaceLayout()
      latestMetrics = state.nativeMetrics
      latestVerticalBarEdge = layout.verticalBarEdge
      latestBottomBarInset = layout.bottomBarInset
      return null
    }

    await render(
      <WorkspaceProvider>
        <NativeLayoutObserver />
        <Probe />
      </WorkspaceProvider>,
    )

    expect(mockRequireNativeView).toHaveBeenCalledWith(
      "TimeCalendarLayoutMetrics",
      "LayoutMetrics",
    )

    const observer = screen.getByTestId("native-layout-metrics-observer")
    expect(observer.props.pointerEvents).toBe("none")
    expect(observer.props.style).toEqual(StyleSheet.absoluteFill)

    const duoMetrics: NativeLayoutMetrics = {
      width: 626,
      height: 890,
      hasHinge: true,
      horizontalSizeClass: "regular",
      verticalBarEdge: "right",
      safeArea: { top: 44, bottom: 20, left: 0, right: 16 },
      reservedRegions: [
        { kind: "division", x: 309, y: 0, width: 8, height: 890 },
      ],
      bottomBarInset: 12,
    }

    await act(async () => {
      fireEvent(observer, "metricsChange", { nativeEvent: duoMetrics })
    })

    expect(latestMetrics).toEqual(duoMetrics)
    expect(latestVerticalBarEdge).toBe("right")
    expect(latestBottomBarInset).toBe(12)
  })

  it("forwards Android FoldPosture hinge updates and clears when empty", async () => {
    Dimensions.set({
      window: { width: 840, height: 700, scale: 2, fontScale: 1 },
      screen: { width: 840, height: 700, scale: 2, fontScale: 1 },
    })

    const mockRequireOptionalNativeModule = jest.fn(() => ({}))
    const mockRequireNativeView = jest.fn(() => View)

    const NativeLayoutObserver = loadObserverWithMocks({
      os: "android",
      requireOptionalNativeModule: mockRequireOptionalNativeModule,
      requireNativeView: mockRequireNativeView,
    })

    let latestHinge: { readonly x: number; readonly width: number } | null =
      null

    function Probe() {
      const state = useWorkspaceState()
      latestHinge = state.androidHinge
      return null
    }

    await render(
      <WorkspaceProvider>
        <NativeLayoutObserver />
        <Probe />
      </WorkspaceProvider>,
    )

    expect(mockRequireNativeView).toHaveBeenCalledWith(
      "TimeCalendarLayoutMetrics",
      "FoldPosture",
    )

    const observer = screen.getByTestId("native-fold-posture-observer")
    expect(observer.props.pointerEvents).toBe("none")
    expect(observer.props.style).toEqual(StyleSheet.absoluteFill)

    await act(async () => {
      fireEvent(observer, "hingeChange", {
        nativeEvent: { x: 420, width: 12 },
      })
    })
    expect(latestHinge).toEqual({ x: 420, width: 12 })

    await act(async () => {
      fireEvent(observer, "hingeChange", { nativeEvent: {} })
    })
    expect(latestHinge).toBeNull()
  })
})
