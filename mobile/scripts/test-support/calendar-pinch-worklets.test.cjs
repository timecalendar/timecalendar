const assert = require("node:assert/strict")
const { test } = require("node:test")
const {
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
    textLineHeight: 13,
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
        { hour: 10, label: "10:00", settledPixelsPerHour: before },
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
