const assert = require("node:assert/strict")
const { test } = require("node:test")
const fs = require("node:fs")
const path = require("node:path")
const {
  RENDERER_WORKLET_FILES,
  inspectRendererWorklets,
  createRuntime,
  fixture,
  handlers,
  find,
  mix,
  paintedGeometry,
} = require("./calendar-worklet-runtime.cjs")

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`)
}
// Interval edges snap to the device grid (PixelRatio 3), so back-to-back
// tiles meet exactly; the height is the snapped bottom minus the snapped top.
const snap = (minute, scale) => Math.round((minute / 60) * scale * 3) / 3
function intervalHeight(tile, scale) {
  return Math.max(
    snap(tile.endMinute, scale) - snap(tile.startMinute, scale),
    1 / 3,
  )
}
function tileProps(tile, settledPixelsPerHour) {
  return {
    tile,
    settledPixelsPerHour,
    handlers,
    t: () => "View details",
    pageKey: "day:1",
    dateKey: "2026-06-15",
    committed: true,
    columnWidth: 320,
    fontScale: 1,
  }
}
function assertLiveTile(runtime, tree, tile, scale) {
  const painted = paintedGeometry(runtime.snapshot(tree))
  const surfaces = painted.filter((node) => node.color === "red")
  // One surface laid out at its live height: no slices, no scaled layers.
  assert.equal(surfaces.length, 1)
  const expectedTop =
    Math.round((tile.startMinute / 60) * scale * 3) / 3 -
    (tile.shape === "point" ? 2 : 0)
  const height = tile.shape === "point" ? 4 : intervalHeight(tile, scale)
  close(surfaces[0].top, expectedTop)
  close(surfaces[0].height, height)
  const texts = painted.filter((node) => node.type === "Text")
  if (tile.shape === "interval") assert.ok(texts.length > 0)
  for (const text of texts) close(text.textScale, 1)
  return surfaces
}

for (const tile of [
  fixture(),
  fixture("interval", 600, 602),
  fixture("interval", 600, 601),
  fixture("point", 600, 600),
]) {
  test(`compiled worklets subscribe and track every live surface: ${tile.shape} ${tile.endMinute - tile.startMinute}m`, () => {
    const runtime = createRuntime()
    const tree = runtime.render(runtime.page.CalendarTile, tileProps(tile, 60))
    assert.equal(runtime.styles.length, 1)
    assert.equal(
      runtime.listeners.size,
      1,
      "the surface geometry needs a mapper input",
    )
    assertLiveTile(runtime, tree, tile, 60)
    // No component render between writes: two pinches in opposite directions,
    // then cancellation back to its baseline and another pinch.
    for (const scale of [65, 80, 90, 75, 50, 40, 50, 60, 120, 60]) {
      runtime.pixelsPerHour.set(scale)
      assertLiveTile(runtime, tree, tile, scale)
    }
    for (const style of runtime.styles) assert.equal(style.runs, 11)
  })
}

for (const [before, after] of [
  [60, 80],
  [80, 60],
  [60, 120],
  [120, 40],
  [40, 90],
]) {
  test(`both native settlement orders preserve all visible geometry: ${before} -> ${after}`, () => {
    const runtime = createRuntime(before)
    const cases = [
      [runtime.page.CalendarTile, tileProps(fixture(), before)],
      [
        runtime.page.CalendarTile,
        tileProps(fixture("interval", 600, 601), before),
      ],
      [
        runtime.page.CalendarTile,
        tileProps(fixture("point", 600, 600), before),
      ],
      [
        runtime.canvas.GridLine,
        { minute: 600, color: "gray", settledPixelsPerHour: before },
      ],
      [
        runtime.canvas.GridLine,
        { minute: 660, color: "gray", settledPixelsPerHour: before },
      ],
      [
        runtime.canvas.HourLabel,
        {
          hour: 10,
          label: "10:00",
          fontScale: 2,
          settledPixelsPerHour: before,
        },
      ],
      [
        runtime.page.NowIndicator,
        {
          testID: "now",
          minuteOfDay: 600,
          color: "blue",
          accessibilityLabel: "Now",
          settledPixelsPerHour: before,
        },
      ],
    ]
    for (const [Component, props] of cases) {
      runtime.pixelsPerHour.set(before)
      const tree = runtime.render(Component, props)
      runtime.pixelsPerHour.set(after)
      const held = runtime.snapshot(tree)
      const settled = runtime.snapshot(
        runtime.render(Component, { ...props, settledPixelsPerHour: after }),
      )
      if (Component === runtime.canvas.HourLabel) {
        // Half of its line of 13 points, which grows to 1.2 times at most.
        const top = Math.round((10 * after - (13 * 1.2) / 2) * 3) / 3
        for (const label of [held, settled])
          close(label.animated.transform[0].translateY, top)
      }
      // Paint has two independently delivered inputs. Enumerate both one-frame
      // mixed states instead of trusting final rendered styles or an onLayout.
      const geometry = (value) =>
        paintedGeometry(value).filter(
          (node) =>
            node.type !== "Text" || Component === runtime.canvas.HourLabel,
        )
      for (const frame of [mix(settled, held), mix(held, settled), settled]) {
        assert.deepEqual(geometry(frame), geometry(held), Component.name)
      }
    }
  })
}

for (const platform of ["ios", "android"]) {
  test(`settled native targets and focus observers follow consecutive zooms on ${platform}`, () => {
    const runtime = createRuntime(60, platform)
    for (const tile of [
      fixture(),
      fixture("interval", 0, 1),
      fixture("interval", 1439, 1440),
      fixture("point", 600, 600),
    ]) {
      for (const scale of [60, 80, 120, 40, 60]) {
        runtime.pixelsPerHour.set(scale)
        const tree = runtime.snapshot(
          runtime.render(runtime.page.CalendarTile, tileProps(tile, scale)),
        )
        const target = find(
          tree,
          (node) => node.props?.testID === "owned-calendar-event-fixture",
        )
        const button = find(target, (node) => node.type === "Pressable")
        const observer = find(target, (node) => node.type === "FocusObserver")
        const height = tile.shape === "point" ? 4 : intervalHeight(tile, scale)
        const top =
          Math.round((tile.startMinute / 60) * scale * 3) / 3 -
          (tile.shape === "point" ? 2 : 0)
        const targetHeight = Math.max(height, platform === "ios" ? 44 : 48)
        close(target.layout.height, targetHeight)
        close(
          target.layout.top,
          Math.max(
            0,
            Math.min(
              top + height / 2 - targetHeight / 2,
              24 * scale - targetHeight,
            ),
          ),
        )
        assert.deepEqual(target.animated, {})
        assert.equal(button.props.accessibilityLabel, "Fixture")
        assert.equal(observer.props.identity, tile.key)
        assert.equal(button.layout.flex, 1)
        assert.equal(observer.layout.flex, 1)
      }
    }
  })
}

test("a settled page paints tiles without a transform at rest", () => {
  for (const scale of [40, 60, 90, 120]) {
    const runtime = createRuntime(scale)
    const tree = runtime.snapshot(
      runtime.render(runtime.page.CalendarTile, tileProps(fixture(), scale)),
    )
    for (const node of [tree].flat(Infinity))
      assert.equal(
        JSON.stringify(node).includes("scaleY"),
        false,
        "no tile layer may be scaled at rest",
      )
  }
})

test("an unsettled page keeps its painted tile and drops only the target", () => {
  const runtime = createRuntime(60)
  const props = { ...tileProps(fixture(), 60), committed: false }
  const tree = runtime.snapshot(
    runtime.render(runtime.page.CalendarTile, props),
  )
  assert.equal(
    [tree].flat(Infinity).filter((node) => node && node.type === "View").length,
    0,
  )
  const painted = paintedGeometry(tree)
  assert.equal(painted.filter((node) => node.color === "red").length, 1)
  // It does not follow a pinch it cannot see.
  runtime.pixelsPerHour.set(120)
  const held = paintedGeometry(runtime.snapshot(tree))
  close(
    held.find((node) => node.color === "red").height,
    painted.find((node) => node.color === "red").height,
  )
})

// Every production renderer worklet, by the name a reader finds in the source.
// A site missing here, or compiled to anything but one closure-safe worklet,
// fails the contract.
const EXPECTED_WORKLETS = {
  "owned-calendar-canvas.tsx": ["fullDayRowStyle"],
  "owned-calendar-geometry.ts": [
    "dayRowHeight",
    "useMinutePositionStyle",
    "useScrollLockProps",
  ],
  "owned-calendar-zoom.ts": [
    "boundedRawOffset",
    "unlockScrollIfReleased",
    "Pinch.onTouchesDown",
    "Pinch.onTouchesUp",
    "Pinch.onTouchesCancelled",
    "Pinch.onStart",
    "Pinch.onUpdate",
    "Pinch.onEnd",
    "Pinch.onFinalize",
    // Returned as `trackNativeTouch`.
    "track",
    "useOwnedCalendarZoom.useAnimatedReaction#prepare",
    "useOwnedCalendarZoom.useAnimatedReaction#react",
    "useAnimatedScrollHandler.onBeginDrag",
    "useAnimatedScrollHandler.onScroll",
  ],
  "owned-calendar-pager.ts": [
    "revive",
    "retire",
    "settleToWorklet",
    "settleToWorklet.withSpring#callback",
    "jumpToWorklet",
    "suspend",
    "adopt",
  ],
  "owned-calendar-pager-gesture.ts": [
    "Pan.onTouchesDown",
    "Pan.onTouchesMove",
    "Pan.onTouchesUp",
    "Pan.onTouchesCancelled",
    "Pan.onBegin",
    "Pan.onStart",
    "Pan.onUpdate",
    "Pan.onEnd",
    "Pan.onFinalize",
    "resetPan",
  ],
  "owned-calendar-pager-slot.tsx": ["usePagerSlotStyle"],
  "owned-calendar-coordinator.ts": ["Native.onBegin", "Native.onFinalize"],
  "owned-calendar-page.tsx": [
    "liveEventVisualGeometry",
    "liveEventInteractionGeometry",
    // CalendarTileVisual's surface geometry.
    "geometryStyle",
    "nowIndicatorTop",
    // NowIndicator's position.
    "positionStyle",
  ],
  "owned-calendar-header.tsx": [
    "liveAllDayLaneHeight",
    // OwnedCalendarAllDayOverlay's floating height.
    "laneStyle",
  ],
}

test("the contract covers every renderer file that declares a worklet", () => {
  const root = path.join(__dirname, "../../src/features/calendar/renderer")
  const withWorklets = fs
    .readdirSync(root)
    .filter(
      (name) =>
        /\.(ts|tsx)$/.test(name) &&
        !/\.test\.tsx?$/.test(name) &&
        // Every hook the runtime workletizes automatically (AUTO_WORKLET_HOOKS).
        /"worklet"|use(AnimatedStyle|AnimatedProps|DerivedValue|AnimatedReaction|FrameCallback|AnimatedScrollHandler)\b|Gesture\.\w+\(/.test(
          fs.readFileSync(path.join(root, name), "utf8"),
        ),
    )
    .sort()
  assert.deepEqual(withWorklets, [...RENDERER_WORKLET_FILES].sort())
  assert.deepEqual(
    Object.keys(EXPECTED_WORKLETS).sort(),
    [...RENDERER_WORKLET_FILES].sort(),
  )
})

for (const file of RENDERER_WORKLET_FILES) {
  test(`${file}: every worklet compiles with a hash and a closure-safe capture list`, () => {
    const { sites, worklets, problems } = inspectRendererWorklets(file)
    assert.deepEqual(problems, [])
    assert.deepEqual(
      sites.map((site) => site.label),
      EXPECTED_WORKLETS[file],
    )
    assert.equal(worklets.length, sites.length)
    for (const worklet of worklets) {
      assert.ok(Number.isInteger(worklet.hash) && worklet.hash > 0)
    }
  })
}

test("the inspector rejects unsafe captures it is meant to catch", () => {
  const file = "owned-calendar-pager-slot.tsx"
  const source = fs.readFileSync(
    path.join(__dirname, "../../src/features/calendar/renderer", file),
    "utf8",
  )
  const anchor = "const width = pageWidthShared ?? staticWidth"
  const body =
    "return { transform: [{ translateX: (index - live) * width.get() }] }"
  assert.ok(source.includes(anchor) && source.includes(body))
  const mutate = (local, use) =>
    source
      .replace(anchor, `${anchor}\n  ${local}`)
      .replace(body, `${use}\n    ${body}`)
  const cases = [
    [
      mutate("const now = new Date()", "now.getTime()"),
      /`new Date\(\)` instance/,
    ],
    [
      mutate("const seen = new Map<number, number>()", "seen.get(1)"),
      /`new Map\(\)` instance/,
    ],
    [
      mutate("const twice = (x: number) => x * 2", "twice(index)"),
      /calls the JS function `twice` on the UI thread/,
    ],
    [
      source.replace(body, "pagerPageWidth(index)\n    " + body),
      /calls the JS function `pagerPageWidth` on the UI thread/,
    ],
  ]
  for (const [mutated, expected] of cases) {
    const { problems } = inspectRendererWorklets(file, mutated)
    assert.ok(
      problems.some((problem) => expected.test(problem)),
      `${expected} not in ${JSON.stringify(problems)}`,
    )
  }
})

test("the canvas day row height follows pixelsPerHour through the mapper", () => {
  const runtime = createRuntime(60)
  const scrollLocked = runtime.sharedValue(false)
  const tree = runtime.render(runtime.canvas.OwnedCalendarCanvas, {
    locale: "en",
    uses24HourClock: true,
    initialVerticalOffset: 0,
    scrollRef: {},
    verticalScrollProps: runtime.geometry.useScrollLockProps(scrollLocked),
    pager: { spaceKey: "day", pageWidth: 0, panGesture: {} },
    children: null,
  })
  const row = find(tree, (node) => node.props?.testID === "owned-calendar-day")
  const height = () => runtime.snapshot(row).animated.height
  close(height(), runtime.geometry.dayRowHeight(60))
  for (const scale of [80, 120, 40, 60]) {
    runtime.pixelsPerHour.set(scale)
    close(height(), runtime.geometry.dayRowHeight(scale))
  }
})

test("useScrollLockProps toggles scrollEnabled as the lock shared value changes", () => {
  const runtime = createRuntime(60)
  const scrollLocked = runtime.sharedValue(false)
  const props = runtime.geometry.useScrollLockProps(scrollLocked)
  assert.equal(props.scrollEnabled, true)
  assert.equal(scrollLocked.listeners.size, 1, "the lock is a mapper input")
  scrollLocked.set(true)
  assert.equal(props.scrollEnabled, false)
  scrollLocked.set(false)
  assert.equal(props.scrollEnabled, true)
  assert.equal(runtime.styles[0].runs, 3)
})

test("usePagerSlotStyle tracks livePage, the generation and the page width", () => {
  const runtime = createRuntime(60)
  const livePage = runtime.sharedValue(10)
  const activeGeneration = runtime.sharedValue(1)
  const pageWidthShared = runtime.sharedValue(300)
  const source = {
    livePage,
    activeGeneration,
    generation: 2,
    origin: 12,
    pageWidth: 300,
    pageWidthShared,
  }
  const style = runtime.pagerSlot.usePagerSlotStyle(source, 13)
  const translateX = () => style.transform[0].translateX
  // Until the UI thread adopts generation 2, the slot rests at its origin.
  assert.equal(translateX(), 300)
  livePage.set(11)
  assert.equal(translateX(), 300)
  activeGeneration.set(2)
  assert.equal(translateX(), 600)
  livePage.set(12.5)
  assert.equal(translateX(), 150)
  pageWidthShared.set(320)
  assert.equal(translateX(), 160)
  // Without a shared width the slot falls back to its static page width.
  runtime.reset()
  const fallback = runtime.pagerSlot.usePagerSlotStyle(
    { ...source, pageWidthShared: undefined },
    13,
  )
  assert.equal(fallback.transform[0].translateX, 150)
})
