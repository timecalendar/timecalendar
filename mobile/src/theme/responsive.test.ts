import {
  deriveSharedTopBand,
  deriveWorkspaceLayout,
  type NativeLayoutMetrics,
  resolveResponsiveLayout,
  ResponsiveBreakpoints,
  ResponsiveContentWidths,
  type ResponsiveLane,
  shouldForceCompactCalendar,
  WorkspaceDimensions,
} from "@/theme/responsive"
import { MaxContentWidth, Spacing } from "@/theme/tokens"

type ExpectedCappedMetrics = {
  width: number
  sizeClass: "compact" | "tablet"
  gutter: number
  readableWidth: number
  readableInset: number
  standardWidth: number
  standardInset: number
  isColumnEligible: boolean
}

const cappedCases: ExpectedCappedMetrics[] = [
  {
    width: 390,
    sizeClass: "compact",
    gutter: Spacing.four,
    readableWidth: 342,
    readableInset: 24,
    standardWidth: 342,
    standardInset: 24,
    isColumnEligible: false,
  },
  {
    width: 599,
    sizeClass: "compact",
    gutter: Spacing.four,
    readableWidth: 551,
    readableInset: 24,
    standardWidth: 551,
    standardInset: 24,
    isColumnEligible: false,
  },
  {
    width: 600,
    sizeClass: "tablet",
    gutter: Spacing.six,
    readableWidth: 472,
    readableInset: 64,
    standardWidth: 472,
    standardInset: 64,
    isColumnEligible: false,
  },
  {
    width: 768,
    sizeClass: "tablet",
    gutter: Spacing.six,
    readableWidth: 640,
    readableInset: 64,
    standardWidth: 640,
    standardInset: 64,
    isColumnEligible: false,
  },
  {
    width: 800,
    sizeClass: "tablet",
    gutter: Spacing.six,
    readableWidth: 640,
    readableInset: 80,
    standardWidth: 672,
    standardInset: 64,
    isColumnEligible: false,
  },
  {
    width: 834,
    sizeClass: "tablet",
    gutter: Spacing.six,
    readableWidth: 640,
    readableInset: 97,
    standardWidth: 706,
    standardInset: 64,
    isColumnEligible: true,
  },
  {
    width: 1024,
    sizeClass: "tablet",
    gutter: Spacing.six,
    readableWidth: 640,
    readableInset: 192,
    standardWidth: 800,
    standardInset: 112,
    isColumnEligible: true,
  },
]

describe("resolveResponsiveLayout", () => {
  it.each(cappedCases)(
    "resolves capped lanes at $width points",
    ({
      width,
      sizeClass,
      gutter,
      readableWidth,
      readableInset,
      standardWidth,
      standardInset,
      isColumnEligible,
    }) => {
      expect(resolveResponsiveLayout(width, "readable")).toEqual({
        lane: "readable",
        ownerWidth: width,
        isMeasured: true,
        sizeClass,
        gutter,
        contentWidth: readableWidth,
        outerInset: readableInset,
        maxContentWidth: ResponsiveContentWidths.readable,
        isColumnEligible,
      })
      expect(resolveResponsiveLayout(width, "standard")).toEqual({
        lane: "standard",
        ownerWidth: width,
        isMeasured: true,
        sizeClass,
        gutter,
        contentWidth: standardWidth,
        outerInset: standardInset,
        maxContentWidth: ResponsiveContentWidths.standard,
        isColumnEligible,
      })
    },
  )

  it.each(cappedCases)("keeps full bleed at $width points", ({ width }) => {
    const expectedClass =
      width >= ResponsiveBreakpoints.tablet ? "tablet" : "compact"
    expect(resolveResponsiveLayout(width, "fullBleed")).toEqual({
      lane: "fullBleed",
      ownerWidth: width,
      isMeasured: true,
      sizeClass: expectedClass,
      gutter: 0,
      contentWidth: width,
      outerInset: 0,
      maxContentWidth: null,
      isColumnEligible: width >= ResponsiveBreakpoints.optionalColumns,
    })
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "keeps %s in the compact unmeasured state",
    (width) => {
      const lane: ResponsiveLane = "readable"
      expect(resolveResponsiveLayout(width, lane)).toEqual({
        lane,
        ownerWidth: 0,
        isMeasured: false,
        sizeClass: "compact",
        gutter: Spacing.four,
        contentWidth: 0,
        outerInset: 0,
        maxContentWidth: ResponsiveContentWidths.readable,
        isColumnEligible: false,
      })
    },
  )

  it("keeps the standard cap compatible with MaxContentWidth", () => {
    expect(ResponsiveContentWidths.standard).toBe(MaxContentWidth)
  })
})

describe("deriveWorkspaceLayout", () => {
  it("stays compact on standard portrait phones and narrow iPad Split View", () => {
    const phone = deriveWorkspaceLayout({
      width: 393,
      height: 852,
      platform: "ios",
    })
    expect(phone.widthClass).toBe("compact")
    expect(phone.heightClass).toBe("regular")
    expect(phone.usesSplitView).toBe(false)
    expect(phone.navigationStyle).toBe("tabs")

    const splitThird = deriveWorkspaceLayout({
      width: 340,
      height: 820,
      platform: "ios",
    })
    expect(splitThird.usesSplitView).toBe(false)
    expect(shouldForceCompactCalendar(splitThird.mainWidth)).toBe(true)
  })

  it("classifies iPhone Duo Outer (466x678) as compact + short height", () => {
    const duoOuter = deriveWorkspaceLayout({
      width: 466,
      height: 678,
      platform: "ios",
    })
    expect(duoOuter.widthClass).toBe("compact")
    expect(duoOuter.heightClass).toBe("short")
    expect(duoOuter.usesSplitView).toBe(false)
  })

  it("keeps landscape slab phones compact because height is short", () => {
    const landscapePhone = deriveWorkspaceLayout({
      width: 852,
      height: 393,
      platform: "ios",
    })
    expect(landscapePhone.widthClass).toBe("compact")
    expect(landscapePhone.heightClass).toBe("short")
    expect(landscapePhone.usesSplitView).toBe(false)
  })

  it("aligns iPhone Duo Inner Portrait (626x890) split onto the native hinge", () => {
    const metrics: NativeLayoutMetrics = {
      width: 626,
      height: 890,
      hasHinge: true,
      horizontalSizeClass: "regular",
      verticalBarEdge: "right",
      safeArea: { top: 44, bottom: 20, left: 0, right: 16 },
      reservedRegions: [
        { kind: "division", x: 309, y: 0, width: 8, height: 890 },
        { kind: "occlusion", x: 480, y: 0, width: 146, height: 44 },
      ],
      bottomBarInset: 12,
    }
    const layout = deriveWorkspaceLayout({
      width: 626,
      height: 890,
      platform: "ios",
      nativeMetrics: metrics,
      companionVisible: true,
    })
    expect(layout.widthClass).toBe("medium")
    expect(layout.usesSplitView).toBe(true)
    expect(layout.navigationStyle).toBe("topBar")
    expect(layout.alignedToHinge).toBe(true)
    expect(layout.mainWidth).toBe(309)
    expect(layout.companionGap).toBe(8)
    expect(layout.companionWidth).toBe(293)
    expect(layout.verticalBarEdge).toBe("right")
    expect(layout.bottomBarInset).toBe(12)
    expect(deriveSharedTopBand(metrics)).toEqual({
      height: 44,
      left: 0,
      right: 146,
    })
  })

  it("gives iPad Pro 13 landscape 3 panes, and suppresses sidebar on narrower portrait iPad when companion opens", () => {
    const ipadLandscape = deriveWorkspaceLayout({
      width: 1366,
      height: 1024,
      platform: "ios",
      sidebarPreferredVisible: true,
      companionVisible: true,
    })
    expect(ipadLandscape.widthClass).toBe("expanded")
    expect(ipadLandscape.navigationStyle).toBe("sidebar")
    expect(ipadLandscape.sidebarVisible).toBe(true)
    expect(ipadLandscape.sidebarSuppressedByCompanion).toBe(false)
    expect(ipadLandscape.companionVisible).toBe(true)
    expect(ipadLandscape.mainWidth).toBeGreaterThanOrEqual(
      WorkspaceDimensions.minMainWidthThreePane,
    )

    const ipadPortrait = deriveWorkspaceLayout({
      width: 834,
      height: 1194,
      platform: "ios",
      sidebarPreferredVisible: true,
      companionVisible: true,
    })
    expect(ipadPortrait.navigationStyle).toBe("sidebar")
    expect(ipadPortrait.sidebarVisible).toBe(false)
    expect(ipadPortrait.sidebarSuppressedByCompanion).toBe(true)
    expect(ipadPortrait.companionVisible).toBe(true)
  })

  it("uses Material 3 rail and aligns to FoldingFeature on Android Fold/Tab", () => {
    const fold = deriveWorkspaceLayout({
      width: 720,
      height: 840,
      platform: "android",
      androidHinge: { x: 356, width: 8 },
      companionVisible: true,
    })
    expect(fold.usesSplitView).toBe(true)
    expect(fold.navigationStyle).toBe("rail")
    expect(fold.sidebarWidth).toBe(WorkspaceDimensions.railWidth)
    expect(fold.alignedToHinge).toBe(true)
    expect(fold.mainWidth).toBe(356 - WorkspaceDimensions.railWidth)
    expect(fold.companionGap).toBe(8)
  })
})
