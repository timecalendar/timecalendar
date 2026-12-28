import { render } from "@testing-library/react-native"
import { StyleSheet, Text, type TextStyle } from "react-native"

import { PageSurfaceContext } from "@/components/chrome"
import { usePlatform } from "@/test-support/platform"
import { Colors, ListGeometry, PageRhythm, Spacing, TypeRamp } from "@/theme"

import { ListRow } from "./list-row"
import {
  ListSection,
  ListSectionFooter,
  ListSectionHeader,
} from "./list-section"

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}))

function flat(element: { props: { style?: unknown } }): TextStyle {
  return StyleSheet.flatten(element.props.style as TextStyle) ?? {}
}

const container = (view: Awaited<ReturnType<typeof render>>, id: string) =>
  flat(view.getByTestId(id).parent!)

describe.each(["ios", "android"] as const)("ListSection on %s", (platform) => {
  usePlatform(platform)
  const ios = platform === "ios"

  it.each([
    [1, ["single"]],
    [2, ["first", "last"]],
    [3, ["first", "middle", "last"]],
  ] as const)(
    "positions %d rows and skips null children",
    async (count, positions) => {
      const view = await render(
        <ListSection testID="section">
          {null}
          {positions
            .map((_, index) => `row-${index}`)
            .map((id) => (
              <ListRow key={id} label={id} onPress={jest.fn()} testID={id} />
            ))}
          {false}
        </ListSection>,
      )
      positions.forEach((position, index) => {
        const style = container(view, `row-${index}`)
        const opensTop = position === "first" || position === "single"
        const closesBottom = position === "last" || position === "single"
        if (ios) {
          expect(style.borderTopLeftRadius === 0).toBe(!opensTop)
          expect(style.borderBottomLeftRadius === 0).toBe(!closesBottom)
        } else {
          const { groupedRadius } = ListGeometry.android
          expect(style.borderTopLeftRadius).toBe(opensTop ? groupedRadius : 0)
          expect(style.borderBottomLeftRadius).toBe(
            closesBottom ? groupedRadius : 0,
          )
          expect(style.marginBottom).toBeUndefined()
        }
      })
      expect(count).toBe(positions.length)
    },
  )

  it("lets the section's position win over a row's own", async () => {
    const view = await render(
      <ListSection>
        <ListRow
          label="Only"
          position="middle"
          onPress={jest.fn()}
          testID="row"
        />
      </ListSection>,
    )
    const style = container(view, "row")
    expect(style.borderTopLeftRadius).not.toBe(0)
    expect(style.borderBottomLeftRadius).not.toBe(0)
    expect(style.borderBottomLeftRadius).not.toBe(0)
  })

  it("titles the section with a header and adds a footer", async () => {
    const view = await render(
      <ListSection testID="section" title="Title" footer="Footer">
        <ListRow label="Row" onPress={jest.fn()} testID="row" />
      </ListSection>,
    )
    const title = view.getByRole("header", { name: "Title" })
    expect(title.props.testID).toBe("section-title")
    expect(title.props.numberOfLines).toBeGreaterThan(0)
    expect(flat(title).color).toBe(
      ios ? Colors.light.textSecondary : Colors.light.actionText,
    )
    expect(flat(title).paddingHorizontal).toBe(
      ListGeometry.rowPaddingHorizontal,
    )
    const footer = view.getByTestId("section-footer")
    // Jest draws at twice the normal text size.
    expect(footer.props.numberOfLines).toBe(16)
    expect(flat(footer).color).toBe(Colors.light.textSecondary)
  })

  it("renders no title or footer when none is given", async () => {
    const view = await render(
      <ListSection testID="section">
        <ListRow label="Row" onPress={jest.fn()} testID="row" />
      </ListSection>,
    )
    expect(view.queryByRole("header")).toBeNull()
    expect(view.queryByTestId("section-footer")).toBeNull()
    expect(flat(view.getByTestId("section")).marginHorizontal).toBeUndefined()
  })

  it("titles without a testID", async () => {
    const view = await render(
      <ListSection title="Title" footer="Footer">
        <ListRow label="Row" onPress={jest.fn()} testID="row" />
      </ListSection>,
    )
    expect(view.getByRole("header").props.testID).toBeUndefined()
    expect(view.getByText("Footer").props.testID).toBeUndefined()
  })

  it("ends with the section gap and keeps its title and footer tight", async () => {
    const view = await render(
      <ListSection testID="section" title="Title" footer="Footer">
        <ListRow label="Row" onPress={jest.fn()} testID="row" />
      </ListSection>,
    )
    // The section owns the gap below it, so its own title opens flush: the
    // previous section's gap already sits above it.
    expect(flat(view.getByTestId("section")).marginBottom).toBe(
      PageRhythm.sectionGap,
    )
    const title = flat(view.getByTestId("section-title"))
    expect(title.paddingTop).toBeUndefined()
    expect(title.paddingBottom).toBe(
      ios
        ? PageRhythm.sectionHeaderGap.ios
        : PageRhythm.sectionHeaderGap.default,
    )
    expect(flat(view.getByTestId("section-footer")).paddingTop).toBe(
      PageRhythm.sectionFooterGap,
    )
  })

  it("places an element where it writes a text footer", async () => {
    const view = await render(
      <ListSection
        testID="section"
        footer={
          <Text testID="summary">
            Every week <Text>until December</Text>
          </Text>
        }
      >
        <ListRow label="Row" onPress={jest.fn()} testID="row" />
      </ListSection>,
    )
    const footer = view.getByTestId("section-footer")
    expect(footer).toContainElement(view.getByTestId("summary"))
    expect(view.getByTestId("summary")).toHaveTextContent(
      "Every week until December",
    )
    expect(flat(footer)).toEqual({
      paddingHorizontal: ListGeometry.rowPaddingHorizontal,
      paddingTop: PageRhythm.sectionFooterGap,
    })
    // The element stays the only thing a screen reader stops on.
    expect(footer.props.accessible).toBeUndefined()
  })

  it("places an element without a testID, and draws no empty footer", async () => {
    const view = await render(
      <>
        <ListSection footer={<Text testID="summary">Every week</Text>}>
          <ListRow label="Row" onPress={jest.fn()} testID="row" />
        </ListSection>
        <ListSection testID="empty" footer="">
          <ListRow label="Other" onPress={jest.fn()} testID="other" />
        </ListSection>
      </>,
    )
    expect(view.getByTestId("summary").parent?.props.testID).toBeUndefined()
    expect(view.queryByTestId("empty-footer")).toBeNull()
  })

  it("draws the footer ListSectionFooter draws", async () => {
    const section = await render(
      <ListSection testID="section" footer="Footer">
        <ListRow label="Row" onPress={jest.fn()} testID="row" />
      </ListSection>,
    )
    const standalone = await render(
      <ListSectionFooter text="Footer" testID="section-footer" />,
    )
    const fromSection = section.getByTestId("section-footer")
    const footer = standalone.getByTestId("section-footer")
    expect(flat(footer)).toEqual(flat(fromSection))
    expect(footer.props.numberOfLines).toBe(fromSection.props.numberOfLines)
  })
})

describe.each(["ios", "android"] as const)(
  "ListSectionHeader on %s",
  (platform) => {
    usePlatform(platform)
    const ios = platform === "ios"
    const titleStep = TypeRamp[ios ? "footnote" : "label"].style
    const titleColor = ios
      ? Colors.light.textSecondary
      : Colors.light.actionText
    const headerGap = ios
      ? PageRhythm.sectionHeaderGap.ios
      : PageRhythm.sectionHeaderGap.default

    it("draws the same title ListSection draws", async () => {
      const section = await render(
        <ListSection testID="section" title="Title">
          <ListRow label="Row" onPress={jest.fn()} testID="row" />
        </ListSection>,
      )
      const header = await render(
        <ListSectionHeader title="Title" testID="section-title" />,
      )
      const fromSection = section.getByRole("header", { name: "Title" })
      const standalone = header.getByRole("header", { name: "Title" })
      expect(standalone.props.testID).toBe("section-title")
      expect(flat(standalone)).toEqual(flat(fromSection))
      expect(flat(standalone).fontSize).toBe(titleStep.fontSize)
      expect(flat(standalone).color).toBe(titleColor)
      expect(standalone.props.numberOfLines).toBe(
        fromSection.props.numberOfLines,
      )
    })

    it("names a title-only heading by its accessibilityLabel", async () => {
      const view = await render(
        <ListSectionHeader title="Title" accessibilityLabel="Spoken title" />,
      )
      expect(view.getByRole("header", { name: "Spoken title" })).toBeTruthy()
    })

    it("joins a detail into one heading named by title and detail", async () => {
      const view = await render(
        <ListSectionHeader
          title="Computer Science"
          detail="Tuesday 10:00"
          testID="header"
        />,
      )
      const headers = view.getAllByRole("header")
      expect(headers).toHaveLength(1)
      expect(headers[0]!.props.testID).toBe("header")
      expect(headers[0]!.props.accessibilityLabel).toBe(
        "Computer Science, Tuesday 10:00",
      )
      expect(flat(headers[0]!).paddingHorizontal).toBe(
        ListGeometry.rowPaddingHorizontal,
      )
      expect(flat(headers[0]!).paddingBottom).toBe(headerGap)
      const title = view.getByText("Computer Science")
      expect(title.props.accessibilityRole).toBeUndefined()
      expect(flat(title).fontSize).toBe(titleStep.fontSize)
      expect(flat(title).color).toBe(titleColor)
      const detail = view.getByText("Tuesday 10:00")
      expect(detail.props.accessibilityRole).toBeUndefined()
      // Jest draws at twice the normal text size.
      expect(detail.props.numberOfLines).toBe(8)
      expect(flat(detail).fontSize).toBe(TypeRamp.footnote.style.fontSize)
      expect(flat(detail).color).toBe(Colors.light.textSecondary)
    })

    it("names the detailed heading by the caller's label", async () => {
      const view = await render(
        <ListSectionHeader
          title="Computer Science"
          detail="Tuesday 10:00"
          accessibilityLabel="Computer Science, changed Tuesday 10:00"
        />,
      )
      expect(
        view.getByRole("header", {
          name: "Computer Science, changed Tuesday 10:00",
        }).props.testID,
      ).toBeUndefined()
    })

    it.each([
      ["title only", undefined],
      ["with a detail", "Detail"],
    ])(
      "opens a separated title a section gap below what precedes it, %s",
      async (_, detail) => {
        const view = await render(
          <ListSectionHeader title="Title" detail={detail} separated />,
        )
        const style = flat(view.getByRole("header"))
        expect(style.paddingTop).toBe(PageRhythm.sectionGap)
        expect(style.paddingBottom).toBe(headerGap)
        // Gestalt proximity: the title is nearer its own card than the one
        // above, so it never reads as that card's caption.
        expect(style.paddingTop).toBeGreaterThan(headerGap)
      },
    )

    it("leaves a title flush unless it is separated", async () => {
      const view = await render(<ListSectionHeader title="Title" />)
      expect(flat(view.getByRole("header")).paddingTop).toBeUndefined()
    })

    it.each([
      ["title only", undefined],
      ["with a detail", "Detail"],
    ])(
      "paints the page canvas behind a pinned title, %s",
      async (_, detail) => {
        const view = await render(
          <PageSurfaceContext.Provider value="grouped">
            <ListSectionHeader title="Title" detail={detail} pinned />
          </PageSurfaceContext.Provider>,
        )
        expect(flat(view.getByRole("header")).backgroundColor).toBe(
          Colors.light.backgroundGrouped,
        )
      },
    )

    it.each([
      ["title only", undefined],
      ["with a detail", "Detail"],
    ])("merges the caller's style last %s", async (_, detail) => {
      const view = await render(
        <ListSectionHeader
          title="Title"
          detail={detail}
          style={{ marginTop: Spacing.four }}
        />,
      )
      const style = flat(view.getByRole("header"))
      expect(style.marginTop).toBe(Spacing.four)
    })
  },
)
