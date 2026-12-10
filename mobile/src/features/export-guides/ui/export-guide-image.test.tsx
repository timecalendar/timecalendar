import { fireEvent, render } from "@testing-library/react-native"
import { router, useLocalSearchParams } from "expo-router"
import { StyleSheet } from "react-native"

import { haptics } from "@/design"
import type { ExportGuideImage as ExportGuideImageValue } from "@/features/export-guides/data"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

import { ExportGuideImage } from "./export-guide-image"
import ExportGuideImageViewerScreen from "./export-guide-image-viewer-screen"

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useLocalSearchParams: jest.fn(() => ({})),
}))
jest.mock("expo-image", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native")
  return { Image: View }
})

const image: ExportGuideImageValue = {
  url: "https://assets.example.com/page.png",
  mimeType: "image/png",
  byteSize: 10,
  width: 300,
  height: 150,
  altText: "Open the export menu",
}

beforeEach(() => {
  jest.clearAllMocks()
  stackToolbarMock.reset()
})

describe("ExportGuideImage", () => {
  it("reserves the image's frame with a skeleton until it loads", async () => {
    const view = await render(
      <ExportGuideImage image={image} testID="img" onFailure={jest.fn()} />,
    )
    const zoom = view.getByTestId("img-zoom")

    expect(StyleSheet.flatten(zoom.props.style)).toMatchObject({
      aspectRatio: 2,
    })
    expect(view.getByTestId("img-skeleton")).toBeTruthy()
    expect(zoom).toBeDisabled()

    await fireEvent(view.getByTestId("img"), "load")
    expect(view.queryByTestId("img-skeleton")).toBeNull()
    expect(view.getByTestId("img-zoom")).toBeEnabled()
  })

  it("opens the full-screen viewer on tap with a selection haptic", async () => {
    const selection = jest.spyOn(haptics, "selection")
    const view = await render(
      <ExportGuideImage image={image} testID="img" onFailure={jest.fn()} />,
    )
    await fireEvent(view.getByTestId("img"), "load")

    const zoom = view.getByTestId("img-zoom")
    expect(zoom.props.accessibilityLabel).toBe("Open the export menu")
    expect(zoom.props.accessibilityHint).toBe("Opens the image full screen")
    await fireEvent.press(zoom)
    expect(selection).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/export-guide-image",
      params: {
        url: image.url,
        alt: image.altText,
        width: "300",
        height: "150",
      },
    })
    selection.mockRestore()
  })
})

describe("ExportGuideImageViewerScreen", () => {
  it("draws the image zoomable and closes with the native xmark", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({
      url: image.url,
      alt: image.altText,
      width: "300",
      height: "150",
    })
    const view = await render(<ExportGuideImageViewerScreen />)

    const picture = view.getByTestId("export-guide-image-viewer-image")
    expect(picture.props.source).toEqual({ uri: image.url })
    expect(picture.props.accessibilityLabel).toBe("Open the export menu")
    expect(
      view.getByTestId("export-guide-image-viewer-scroll").props
        .maximumZoomScale,
    ).toBeGreaterThan(1)

    const close = view.getByTestId("toolbar-button-xmark")
    expect(close.props.accessibilityLabel).toBe("Close image")
    await fireEvent.press(close)
    expect(router.back).toHaveBeenCalledTimes(1)
  })

  it("refuses a non-https image from an untrusted deep link", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({
      url: "javascript:alert(1)",
    })
    const view = await render(<ExportGuideImageViewerScreen />)

    expect(
      view.getByTestId("export-guide-image-viewer-unavailable"),
    ).toBeTruthy()
    expect(view.queryByTestId("export-guide-image-viewer-image")).toBeNull()
  })
})
