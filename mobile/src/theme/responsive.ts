import { MaxContentWidth, Spacing } from "@/theme/tokens"

export const ResponsiveBreakpoints = {
  tablet: 600,
  optionalColumns: 834,
} as const

export const ResponsiveContentWidths = {
  readable: 640,
  standard: MaxContentWidth,
} as const

export const WorkspaceBreakpoints = {
  medium: 600,
  expanded: 834,
  /** Below this calendar canvas width, 5-day Week becomes cramped slivers. */
  compactCalendarFloor: 520,
  /** Landscape phones and iPhone Duo Outer (678 pt) fall into short height. */
  shortHeightCeiling: 700,
} as const

export const WorkspaceDimensions = {
  sidebarWidth: 248,
  railWidth: 72,
  companionMinWidth: 300,
  companionMaxWidth: 400,
  minMainWidthWithCompanion: 320,
  minMainWidthThreePane: 460,
} as const

export type ResponsiveSizeClass = "compact" | "tablet"
export type ResponsiveLane = "readable" | "standard" | "fullBleed"

export type ResponsiveLayoutMetrics = {
  lane: ResponsiveLane
  ownerWidth: number
  isMeasured: boolean
  sizeClass: ResponsiveSizeClass
  gutter: number
  contentWidth: number
  outerInset: number
  maxContentWidth: number | null
  isColumnEligible: boolean
}

export type ReservedRegion = {
  readonly kind: "division" | "occlusion"
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type NativeLayoutMetrics = {
  readonly width: number
  readonly height: number
  readonly hasHinge?: boolean
  readonly horizontalSizeClass: "compact" | "regular"
  readonly verticalBarEdge: "none" | "left" | "right"
  readonly safeArea: {
    readonly top: number
    readonly bottom: number
    readonly left: number
    readonly right: number
  }
  readonly reservedRegions: readonly ReservedRegion[]
  readonly bottomBarInset?: number
}

export type VerticalHinge = {
  readonly x: number
  readonly width: number
}

export type SharedTopBand = {
  readonly height: number
  readonly left: number
  readonly right: number
}

export type WorkspaceWidthClass = "compact" | "medium" | "expanded"
export type WorkspaceHeightClass = "short" | "regular"
export type WorkspaceNavigationStyle = "tabs" | "topBar" | "sidebar" | "rail"

export type WorkspaceLayout = {
  readonly width: number
  readonly height: number
  readonly widthClass: WorkspaceWidthClass
  readonly heightClass: WorkspaceHeightClass
  readonly usesSplitView: boolean
  readonly navigationStyle: WorkspaceNavigationStyle
  readonly sidebarVisible: boolean
  readonly sidebarWidth: number
  readonly sidebarSuppressedByCompanion: boolean
  readonly companionSupported: boolean
  readonly companionVisible: boolean
  readonly companionWidth: number
  readonly companionGap: number
  readonly mainWidth: number
  readonly alignedToHinge: boolean
  readonly verticalBarEdge: "none" | "left" | "right"
  readonly sharedTopBand: SharedTopBand | null
  readonly bottomBarInset: number
}

export function resolveResponsiveLayout(
  ownerWidth: number,
  lane: ResponsiveLane,
): ResponsiveLayoutMetrics {
  const normalizedWidth =
    Number.isFinite(ownerWidth) && ownerWidth > 0 ? ownerWidth : 0
  const isMeasured = normalizedWidth > 0
  const sizeClass =
    isMeasured && normalizedWidth >= ResponsiveBreakpoints.tablet
      ? "tablet"
      : "compact"
  const isColumnEligible =
    isMeasured && normalizedWidth >= ResponsiveBreakpoints.optionalColumns

  if (lane === "fullBleed") {
    return {
      lane,
      ownerWidth: normalizedWidth,
      isMeasured,
      sizeClass,
      gutter: 0,
      contentWidth: normalizedWidth,
      outerInset: 0,
      maxContentWidth: null,
      isColumnEligible,
    }
  }

  const gutter = sizeClass === "tablet" ? Spacing.six : Spacing.four
  const maxContentWidth = ResponsiveContentWidths[lane]
  const contentWidth = Math.min(
    Math.max(normalizedWidth - 2 * gutter, 0),
    maxContentWidth,
  )

  return {
    lane,
    ownerWidth: normalizedWidth,
    isMeasured,
    sizeClass,
    gutter,
    contentWidth,
    outerInset: (normalizedWidth - contentWidth) / 2,
    maxContentWidth,
    isColumnEligible,
  }
}

export function shouldForceCompactCalendar(canvasWidth: number): boolean {
  return (
    Number.isFinite(canvasWidth) &&
    canvasWidth > 0 &&
    canvasWidth < WorkspaceBreakpoints.compactCalendarFloor
  )
}

/**
 * Where a bar can share the top safe area with the system status on a hinged
 * device (such as iPhone Duo): the status block occupies one end, leaving the
 * rest free. Returns null on non-hinged devices or when no single-sided block
 * is active.
 */
export function deriveSharedTopBand(
  metrics: NativeLayoutMetrics | null | undefined,
): SharedTopBand | null {
  if (metrics?.hasHinge !== true || metrics.safeArea.top <= 0) return null
  const blocks = metrics.reservedRegions.filter(
    (region) =>
      region.kind === "occlusion" &&
      region.y <= 0 &&
      region.height >= metrics.safeArea.top - 1,
  )
  const block = blocks[0]
  if (blocks.length !== 1 || block === undefined) return null
  const height = metrics.safeArea.top
  if (
    block.x > metrics.width / 2 &&
    block.x + block.width >= metrics.width - 1
  ) {
    return { height, left: 0, right: metrics.width - block.x }
  }
  if (block.x <= 1 && block.x + block.width < metrics.width / 2) {
    return { height, left: block.x + block.width, right: 0 }
  }
  return null
}

/**
 * Finds a vertical full-height division (iPhone Duo iOS 27.1 reservedRegion or
 * Android Jetpack WindowManager FoldingFeature) that leaves room for both the
 * main canvas and the companion pane without straddling the crease.
 */
export function resolveVerticalHinge(input: {
  readonly width: number
  readonly height: number
  readonly nativeMetrics?: NativeLayoutMetrics | null
  readonly androidHinge?: VerticalHinge | null
}): VerticalHinge | null {
  if (input.androidHinge != null && input.androidHinge.x > 0) {
    return input.androidHinge
  }
  const metrics = input.nativeMetrics
  if (!metrics) return null
  const division = metrics.reservedRegions.find(
    (region) => region.kind === "division" && region.height >= input.height / 2,
  )
  if (!division) return null
  return { x: division.x, width: division.width }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function deriveWorkspaceLayout(input: {
  readonly width: number
  readonly height: number
  readonly platform: "ios" | "android" | string
  readonly nativeMetrics?: NativeLayoutMetrics | null
  readonly androidHinge?: VerticalHinge | null
  readonly sidebarPreferredVisible?: boolean
  readonly companionVisible?: boolean
}): WorkspaceLayout {
  const width =
    Number.isFinite(input.width) && input.width > 0 ? input.width : 0
  const height =
    Number.isFinite(input.height) && input.height > 0 ? input.height : 0
  const metrics = input.nativeMetrics ?? null
  const horizontalSafe =
    (metrics?.safeArea.left ?? 0) + (metrics?.safeArea.right ?? 0)
  const usableWidth = Math.max(0, width - horizontalSafe)
  const heightClass: WorkspaceHeightClass =
    height > 0 && height <= WorkspaceBreakpoints.shortHeightCeiling
      ? "short"
      : "regular"

  const hasDuoGeometry =
    metrics !== null &&
    (metrics.hasHinge === true ||
      metrics.verticalBarEdge !== "none" ||
      metrics.reservedRegions.some((r) => r.kind === "division"))

  // Landscape phones are wide (>= 600) but very short (< 480) — stay compact so
  // the calendar uses the full horizontal strip instead of crushing two panes.
  const isTallEnoughForSplit =
    height === 0 || height >= 480 || (hasDuoGeometry && height >= 400)

  let widthClass: WorkspaceWidthClass = "compact"
  if (isTallEnoughForSplit) {
    if (usableWidth >= WorkspaceBreakpoints.expanded) {
      widthClass = "expanded"
    } else if (
      usableWidth >= WorkspaceBreakpoints.medium ||
      (hasDuoGeometry &&
        metrics?.horizontalSizeClass === "regular" &&
        usableWidth >= 560)
    ) {
      widthClass = "medium"
    }
  }

  const usesSplitView = widthClass !== "compact"
  const verticalBarEdge = metrics?.verticalBarEdge ?? "none"
  const sharedTopBand = deriveSharedTopBand(metrics)
  const bottomBarInset = metrics?.bottomBarInset ?? 0

  if (!usesSplitView) {
    return {
      width,
      height,
      widthClass: "compact",
      heightClass,
      usesSplitView: false,
      navigationStyle: "tabs",
      sidebarVisible: false,
      sidebarWidth: 0,
      sidebarSuppressedByCompanion: false,
      companionSupported: false,
      companionVisible: false,
      companionWidth: 0,
      companionGap: 0,
      mainWidth: usableWidth,
      alignedToHinge: false,
      verticalBarEdge,
      sharedTopBand,
      bottomBarInset,
    }
  }

  const isAndroid = input.platform === "android"
  const navigationStyle: WorkspaceNavigationStyle = isAndroid
    ? "rail"
    : widthClass === "expanded"
      ? "sidebar"
      : "topBar"

  const sidebarPreferred = input.sidebarPreferredVisible ?? true
  const baseNavWidth =
    navigationStyle === "rail"
      ? WorkspaceDimensions.railWidth
      : navigationStyle === "sidebar" && sidebarPreferred
        ? WorkspaceDimensions.sidebarWidth
        : 0

  const companionSupported = usableWidth >= WorkspaceBreakpoints.medium
  const companionVisible = companionSupported && input.companionVisible === true

  const hinge = resolveVerticalHinge({
    width,
    height,
    nativeMetrics: metrics,
    androidHinge: input.androidHinge ?? null,
  })

  // On iPhone Duo / Galaxy Z Fold in book posture, snap the main/companion
  // divider cleanly onto the hinge whenever both halves stay readable.
  if (companionVisible && hinge !== null) {
    const leadingOffset =
      (metrics?.safeArea.left ?? 0) +
      (navigationStyle === "rail" ? WorkspaceDimensions.railWidth : 0)
    const leftPane = Math.round(hinge.x - leadingOffset)
    const rightPane = Math.round(
      width - (metrics?.safeArea.right ?? 0) - hinge.x - hinge.width,
    )
    const minHingePane = 260
    if (leftPane >= minHingePane && rightPane >= minHingePane) {
      const sidebarSuppressed =
        navigationStyle === "sidebar" && sidebarPreferred
      return {
        width,
        height,
        widthClass,
        heightClass,
        usesSplitView: true,
        navigationStyle,
        sidebarVisible: navigationStyle === "rail",
        sidebarWidth:
          navigationStyle === "rail" ? WorkspaceDimensions.railWidth : 0,
        sidebarSuppressedByCompanion: sidebarSuppressed,
        companionSupported: true,
        companionVisible: true,
        companionWidth: rightPane,
        companionGap: Math.round(hinge.width),
        mainWidth: leftPane,
        alignedToHinge: true,
        verticalBarEdge,
        sharedTopBand,
        bottomBarInset,
      }
    }
  }

  if (!companionVisible) {
    return {
      width,
      height,
      widthClass,
      heightClass,
      usesSplitView: true,
      navigationStyle,
      sidebarVisible: baseNavWidth > 0,
      sidebarWidth: baseNavWidth,
      sidebarSuppressedByCompanion: false,
      companionSupported,
      companionVisible: false,
      companionWidth: 0,
      companionGap: 0,
      mainWidth: Math.max(0, usableWidth - baseNavWidth),
      alignedToHinge: false,
      verticalBarEdge,
      sharedTopBand,
      bottomBarInset,
    }
  }

  const preferredCompanion = clamp(
    Math.round(usableWidth * 0.36),
    WorkspaceDimensions.companionMinWidth,
    WorkspaceDimensions.companionMaxWidth,
  )

  // Three-pane (Sidebar + Main + Companion) stays open on landscape 11"/13"
  // tablets; on narrower expanded windows (e.g. portrait 11" iPad at 834pt),
  // suppress the collapsible iOS sidebar so the main canvas never gets crushed.
  const canKeepThreePanes =
    navigationStyle !== "sidebar" ||
    usableWidth - baseNavWidth - preferredCompanion >=
      WorkspaceDimensions.minMainWidthThreePane

  const sidebarSuppressedByCompanion =
    navigationStyle === "sidebar" && sidebarPreferred && !canKeepThreePanes
  const effectiveSidebarWidth = sidebarSuppressedByCompanion ? 0 : baseNavWidth
  const maxCompanion = Math.max(
    WorkspaceDimensions.companionMinWidth,
    usableWidth -
      effectiveSidebarWidth -
      WorkspaceDimensions.minMainWidthWithCompanion,
  )
  const companionWidth = Math.min(preferredCompanion, maxCompanion)
  const mainWidth = Math.max(
    0,
    usableWidth - effectiveSidebarWidth - companionWidth,
  )

  return {
    width,
    height,
    widthClass,
    heightClass,
    usesSplitView: true,
    navigationStyle,
    sidebarVisible: effectiveSidebarWidth > 0,
    sidebarWidth: effectiveSidebarWidth,
    sidebarSuppressedByCompanion,
    companionSupported: true,
    companionVisible: true,
    companionWidth,
    companionGap: 0,
    mainWidth,
    alignedToHinge: false,
    verticalBarEdge,
    sharedTopBand,
    bottomBarInset,
  }
}
