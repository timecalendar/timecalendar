import { render, screen } from "@testing-library/react-native"
import { StyleSheet } from "react-native"

import { CircularProgressRing } from "./circular-progress-ring"

const styleOf = (testID: string) =>
  StyleSheet.flatten(
    screen.getByTestId(testID, { includeHiddenElements: true }).props.style,
  )

describe("CircularProgressRing", () => {
  it("renders an empty track only for 0/3 progress", async () => {
    await render(
      <CircularProgressRing
        completed={0}
        total={3}
        color="#0B57D0"
        testID="ring"
      />,
    )

    expect(styleOf("ring")).toMatchObject({ width: 14, height: 14 })
    expect(styleOf("ring-track")).toMatchObject({
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: "#0B57D0",
      opacity: 0.28,
    })
    expect(
      screen.queryByTestId("ring-right-clip", { includeHiddenElements: true }),
    ).toBeNull()
    expect(
      screen.queryByTestId("ring-left-clip", { includeHiddenElements: true }),
    ).toBeNull()
    expect(
      screen.queryByTestId("ring-complete", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("sweeps 90° clockwise from 12 o'clock for 1/4 progress", async () => {
    await render(
      <CircularProgressRing
        completed={1}
        total={4}
        color="#0B57D0"
        testID="ring"
      />,
    )

    expect(styleOf("ring-right-clip")).toMatchObject({
      left: 7,
      width: 7,
      height: 14,
      overflow: "hidden",
    })
    expect(styleOf("ring-right-arc")).toMatchObject({
      left: -7,
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderTopColor: "transparent",
      borderRightColor: "transparent",
      borderBottomColor: "#0B57D0",
      borderLeftColor: "#0B57D0",
      transform: [{ rotate: "135deg" }],
    })
    expect(
      screen.queryByTestId("ring-left-clip", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("sweeps 180° clockwise for 1/2 progress without mounting the left clip", async () => {
    await render(
      <CircularProgressRing
        completed={1}
        total={2}
        color="#0B57D0"
        testID="ring"
      />,
    )

    expect(styleOf("ring-right-arc").transform).toEqual([{ rotate: "225deg" }])
    expect(
      screen.queryByTestId("ring-left-clip", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("sweeps 270° across both halves for 3/4 progress", async () => {
    await render(
      <CircularProgressRing
        completed={3}
        total={4}
        color="#0B57D0"
        testID="ring"
      />,
    )

    expect(styleOf("ring-right-arc").transform).toEqual([{ rotate: "225deg" }])
    expect(styleOf("ring-left-clip")).toMatchObject({
      left: 0,
      width: 7,
      height: 14,
      overflow: "hidden",
    })
    expect(styleOf("ring-left-arc")).toMatchObject({
      left: 0,
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderTopColor: "#0B57D0",
      borderRightColor: "#0B57D0",
      borderBottomColor: "transparent",
      borderLeftColor: "transparent",
      transform: [{ rotate: "135deg" }],
    })
  })

  it("renders a full-opacity ring and centered checkmark for 3/3 completion", async () => {
    await render(
      <CircularProgressRing
        completed={3}
        total={3}
        color="#146C43"
        testID="ring"
      />,
    )

    expect(styleOf("ring-complete")).toMatchObject({
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: "#146C43",
    })
    expect(styleOf("ring-complete").opacity).toBeUndefined()
    const check = screen.getByTestId("ring-check", {
      includeHiddenElements: true,
    })
    expect(check.props.name).toBe("checkmark")
    expect(check.props.tintColor).toBe("#146C43")
    expect(check.props.size).toBe(8)
    expect(check.props.weight).toBe("bold")
    expect(
      screen.queryByTestId("ring-track", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("supports dense 12pt sizing and 1.5pt stroke width", async () => {
    await render(
      <CircularProgressRing
        completed={2}
        total={2}
        color="#146C43"
        size={12}
        strokeWidth={1.5}
        testID="ring"
      />,
    )

    expect(styleOf("ring")).toMatchObject({ width: 12, height: 12 })
    expect(styleOf("ring-complete")).toMatchObject({
      width: 12,
      height: 12,
      borderRadius: 6,
      borderWidth: 1.5,
    })
    expect(
      screen.getByTestId("ring-check", { includeHiddenElements: true }).props
        .size,
    ).toBe(7)
  })

  it("clamps out-of-range counts safely", async () => {
    const view = await render(
      <CircularProgressRing
        completed={-1}
        total={3}
        color="#0B57D0"
        testID="ring"
      />,
    )
    expect(
      screen.queryByTestId("ring-right-clip", { includeHiddenElements: true }),
    ).toBeNull()

    await view.rerender(
      <CircularProgressRing
        completed={5}
        total={3}
        color="#146C43"
        testID="ring"
      />,
    )
    expect(
      screen.getByTestId("ring-complete", { includeHiddenElements: true }),
    ).toBeTruthy()

    await view.rerender(
      <CircularProgressRing
        completed={0}
        total={0}
        color="#0B57D0"
        testID="ring"
      />,
    )
    expect(
      screen.getByTestId("ring-track", { includeHiddenElements: true }),
    ).toBeTruthy()
    expect(
      screen.queryByTestId("ring-complete", { includeHiddenElements: true }),
    ).toBeNull()
  })
})
