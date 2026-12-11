import { render } from "@testing-library/react-native"
import { Platform, StyleSheet, Text } from "react-native"

import { PageSurfaceContext } from "@/components/chrome"
import { usePlatform } from "@/test-support/platform"
import { Colors, ListGeometry } from "@/theme"

import { ListCell } from "./list-cell"
import { ListSection } from "./list-section"

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>

describe.each(["ios", "android"] as const)("ListCell on %s", (platform) => {
  usePlatform(platform)
  const ios = platform === "ios"

  it("draws one grouped card with inset dividers between cells", async () => {
    const view = await render(
      <ListSection>
        <ListCell testID="a">
          <Text>A</Text>
        </ListCell>
        <ListCell testID="b" leadingWidth={40}>
          <Text>B</Text>
        </ListCell>
        <ListCell testID="c">
          <Text>C</Text>
        </ListCell>
      </ListSection>,
    )
    const radius = ios
      ? Number.parseInt(String(Platform.Version), 10) >= 26
        ? ListGeometry.ios.groupedRadius.glass
        : ListGeometry.ios.groupedRadius.legacy
      : ListGeometry.android.groupedRadius
    expect(flat(view.getByTestId("a")).width).toBe("100%")
    expect(flat(view.getByTestId("a")).borderTopLeftRadius).toBe(radius)
    expect(flat(view.getByTestId("a")).borderBottomLeftRadius).toBe(0)
    expect(flat(view.getByTestId("c")).borderBottomRightRadius).toBe(radius)
    const hidden = { includeHiddenElements: true }
    expect(flat(view.getByTestId("a-separator", hidden)).paddingStart).toBe(16)
    expect(flat(view.getByTestId("b-separator", hidden)).paddingStart).toBe(
      16 + 40 + 16,
    )
    expect(view.queryByTestId("c-separator", hidden)).toBeNull()
    expect(flat(view.getByTestId("a-content"))).toMatchObject({
      paddingHorizontal: ListGeometry.rowPaddingHorizontal,
      minHeight: ios
        ? ListGeometry.ios.rowMinHeight
        : ListGeometry.android.rowMinHeight,
    })
  })

  it("stands alone as a single card", async () => {
    const view = await render(
      <ListCell testID="only">
        <Text>Only</Text>
      </ListCell>,
    )
    expect(flat(view.getByTestId("only")).borderBottomLeftRadius).not.toBe(0)
    expect(
      view.queryByTestId("only-separator", { includeHiddenElements: true }),
    ).toBeNull()
  })

  it("takes the grouped card fill on a grouped page", async () => {
    const view = await render(
      <PageSurfaceContext.Provider value="grouped">
        <ListCell testID="cell">
          <Text>Cell</Text>
        </ListCell>
      </PageSurfaceContext.Provider>,
    )
    expect(flat(view.getByTestId("cell")).backgroundColor).toBe(
      ios ? Colors.light.surfaceGrouped : "#surfaceContainer",
    )
  })
})
