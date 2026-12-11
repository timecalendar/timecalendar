#!/usr/bin/env node
// Draws the TimeCalendar brand mark and every image the app config and the
// store graphics read from it. The geometry below is the source of truth: edit
// it here, never the outputs, then run again from mobile/:
//
//   node scripts/render-brand-assets.mjs
//   node store/scripts/render-store-graphics.mjs graphics
//
// The mark is a calendar card drawn flat: solid fills, no gradient, glow or
// shadow. A pink-red frame runs around the card and merges with the header,
// two binding dots sit on the header, and seven event blocks lie on a
// three-slot grid, so every gap between two blocks is on a shared line.
//
// Rasterised by headless Chromium (store/scripts/chrome.mjs).
import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { screenshotHtml } from "../store/scripts/chrome.mjs"
import { decodePng, encodeOpaquePng } from "../store/scripts/png.mjs"

const mobile = join(dirname(fileURLToPath(import.meta.url)), "..")

// Card space is 0..512.
const CARD = 512
const RADIUS = 64
const FRAME = 16
const MONOCHROME_FRAME = 24
const HEADER = 128
const DOT_RADIUS = 24
const MARGIN = 44
const GUTTER = 26
const CONTENT_TOP = 158
const CONTENT_BOTTOM = 468
const BLOCK_RADIUS = 11
const SLOTS = 3
const COLUMN = (CARD - 2 * MARGIN - 3 * GUTTER) / 4
const SLOT = (CONTENT_BOTTOM - CONTENT_TOP - (SLOTS - 1) * GUTTER) / SLOTS
const columnX = (column) => MARGIN + column * (COLUMN + GUTTER)
// Centred on the first column's right edge and the last column's left edge.
const DOTS = [columnX(0) + COLUMN, columnX(3)]

const TONES = {
  lilac: "#E8A2F1",
  green: "#A9EB9C",
  blue: "#8DC8FF",
  yellow: "#FFE15A",
}
// [column, first slot, slot count, tone]
const BLOCKS = [
  [0, 0, 1, "lilac"],
  [0, 1, 2, "yellow"],
  [1, 0, 2, "green"],
  [1, 2, 1, "blue"],
  [2, 0, 3, "lilac"],
  [3, 0, 2, "blue"],
  [3, 2, 1, "yellow"],
]

const SCHEMES = {
  light: { body: "#FFFFFF", frame: "#F0365A", dot: "#2B2A33" },
  // The card body is the @/theme dark `surfaceGrouped` token.
  dark: { body: "#1C1C1E", frame: "#FF4468", dot: "#0E0E10" },
}
const ICON_TILE = "#FFFFFF"
// Android 13+ re-tints the monochrome layer and reads only its alpha.
const MONOCHROME_INK = "#1C1C1E"

const round = (value) => +value.toFixed(2)

// A rectangle with smoothed corners (Figma corner smoothing, the continuous
// curvature of iOS icons); smoothing 0.6 matches iOS.
function smoothRect(x, y, width, height, radius, smoothing = 0.6) {
  let r = radius
  let s = smoothing
  const budget = Math.min(width, height) / 2
  let p = (1 + s) * r
  if (p > budget) {
    s = Math.max(0, Math.min(s, budget / r - 1))
    p = (1 + s) * r
    if (p > budget) {
      r = budget
      s = 0
      p = r
    }
  }
  const toRadians = (degrees) => (degrees * Math.PI) / 180
  const arcAngle = 90 * (1 - s)
  const arc = Math.sin(toRadians(arcAngle / 2)) * r * Math.SQRT2
  const c =
    r * Math.tan(toRadians((90 - arcAngle) / 4)) * Math.cos(toRadians(45 * s))
  const d = c * Math.tan(toRadians(45 * s))
  const b = (p - arc - c - d) / 3
  const a = 2 * b
  const A = a + b + c
  const n = (values) => values.map(round).join(" ")
  return (
    `M${n([x + width - p, y])}c${n([a, 0, a + b, 0, A, d])}a${n([r, r])} 0 0 1 ${n([arc, arc])}c${n([d, c, d, b + c, d, A])}` +
    `L${n([x + width, y + height - p])}c${n([0, a, 0, a + b, -d, A])}a${n([r, r])} 0 0 1 ${n([-arc, arc])}c${n([-c, d, -(b + c), d, -A, d])}` +
    `L${n([x + p, y + height])}c${n([-a, 0, -(a + b), 0, -A, -d])}a${n([r, r])} 0 0 1 ${n([-arc, -arc])}c${n([-d, -c, -d, -(b + c), -d, -A])}` +
    `L${n([x, y + p])}c${n([0, -a, 0, -(a + b), d, -A])}a${n([r, r])} 0 0 1 ${n([arc, -arc])}c${n([c, -d, b + c, -d, A, -d])}Z`
  )
}

const card = smoothRect(0, 0, CARD, CARD, RADIUS)
// The body sits half a frame inside the silhouette, under the opaque frame, so
// none of its colour reaches the anti-aliased outer edge.
const cardBody = smoothRect(
  FRAME / 2,
  FRAME / 2,
  CARD - FRAME,
  CARD - FRAME,
  RADIUS - FRAME / 2,
)
const blocks = BLOCKS.map(([column, slot, span, tone]) => ({
  path: smoothRect(
    columnX(column),
    CONTENT_TOP + slot * (SLOT + GUTTER),
    COLUMN,
    span * SLOT + (span - 1) * GUTTER,
    BLOCK_RADIUS,
  ),
  tone,
}))
const dots = (fill) =>
  DOTS.map(
    (cx) =>
      `<circle cx="${round(cx)}" cy="${HEADER / 2}" r="${DOT_RADIUS}" fill="${fill}"/>`,
  ).join("")

// The frame is a stroke twice its visible width, clipped to the card: an inner
// border that never grows the silhouette. Each SVG names its own clip path, so
// two of them inlined in one page never resolve each other's.
const frameAndHeader = (fill, frame, clip) =>
  `<g clip-path="url(#${clip})"><rect width="${CARD}" height="${HEADER}" fill="${fill}"/>` +
  `<path d="${card}" fill="none" stroke="${fill}" stroke-width="${2 * frame}"/></g>`

const cardClip = (id) => `<clipPath id="${id}"><path d="${card}"/></clipPath>`

/** The full-colour card, edge to edge in a 512 viewBox. */
function logoSvg(scheme) {
  const { body, frame, dot } = SCHEMES[scheme]
  const clip = `timecalendar-logo-${scheme}-card`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD} ${CARD}">` +
    `<defs>${cardClip(clip)}</defs>` +
    `<path d="${cardBody}" fill="${body}"/>` +
    frameAndHeader(frame, FRAME, clip) +
    dots(dot) +
    blocks
      .map(({ path, tone }) => `<path d="${path}" fill="${TONES[tone]}"/>`)
      .join("") +
    `</svg>`
  )
}

/**
 * The one-colour card: frame, header and blocks in `currentColor`, the body
 * and the binding dots cut out. A thicker frame than the colour card, so the
 * outline holds at themed-icon size.
 */
function markSvg() {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD} ${CARD}">` +
    `<defs>${cardClip("timecalendar-mark-card")}<mask id="timecalendar-mark-glyph" maskUnits="userSpaceOnUse" x="0" y="0" width="${CARD}" height="${CARD}">` +
    frameAndHeader("#FFFFFF", MONOCHROME_FRAME, "timecalendar-mark-card") +
    dots("#000000") +
    blocks.map(({ path }) => `<path d="${path}" fill="#FFFFFF"/>`).join("") +
    `</mask></defs>` +
    `<rect width="${CARD}" height="${CARD}" fill="currentColor" mask="url(#timecalendar-mark-glyph)"/>` +
    `</svg>`
  )
}

// Places a 512 card SVG at `size` px, centred on a `canvas` px square that
// stays transparent unless given a `background`.
const placed = (svg, canvas, size, { color = "#000000", background } = {}) =>
  `<!doctype html><meta charset="utf-8"><style>html,body{margin:0${background ? `;background:${background}` : ""}}` +
  `div{width:${canvas}px;height:${canvas}px;display:grid;place-items:center;color:${color}}` +
  `svg{display:block;width:${size}px;height:${size}px}</style><div>${svg}</div>`

// Everything is drawn and checked first, then written, so a failed render
// leaves the committed assets untouched.
const outputs = new Map()

function render(name, html, canvas, { opaque = false } = {}) {
  const png = screenshotHtml(html, canvas, canvas)
  const image = decodePng(png)
  if (image.width !== canvas || image.height !== canvas)
    throw new Error(
      `Chrome drew ${name} at ${image.width}×${image.height}, not ${canvas}×${canvas}`,
    )
  // Every transparent output has rounded corners, so its corner pixel is empty.
  if (!opaque && image.rgba[3] !== 0)
    throw new Error(
      `Chrome drew ${name} on an opaque background (corner alpha ${image.rgba[3]})`,
    )
  outputs.set(name, opaque ? encodeOpaquePng(image) : png)
}

const header = (what) =>
  `<!-- TimeCalendar ${what}. Generated by mobile/scripts/render-brand-assets.mjs: edit the script, not this file. -->\n`
outputs.set(
  "assets/brand/logo.svg",
  header("logo, light") + logoSvg("light") + "\n",
)
outputs.set(
  "assets/brand/logo-dark.svg",
  header("logo, dark") + logoSvg("dark") + "\n",
)
outputs.set(
  "assets/brand/calendar-mark.svg",
  header("one-colour mark, painted in currentColor") + markSvg() + "\n",
)

// The full-colour card on a transparent square: the store feature graphic's
// logo, and the light launch image (sized by `imageWidth` in app.config.ts).
render("assets/brand/logo.png", placed(logoSvg("light"), 512, 512), 512)
outputs.set(
  "assets/images/splash-icon.png",
  outputs.get("assets/brand/logo.png"),
)

// iOS icon: opaque, the card at the proportion of the shipped icon.
render(
  "assets/images/icon.png",
  placed(logoSvg("light"), 1024, 600, { background: ICON_TILE }),
  1024,
  { opaque: true },
)

// Android adaptive icon layers: 108dp canvases. At 416 of 1024 the card's
// corners stay inside the 66dp safe circle, so a circular mask never cuts it.
render(
  "assets/images/android-icon-foreground.png",
  placed(logoSvg("light"), 1024, 416),
  1024,
)
render(
  "assets/images/android-icon-monochrome.png",
  placed(markSvg(), 1024, 416, { color: MONOCHROME_INK }),
  1024,
)

// The dark launch image.
render(
  "assets/images/splash-icon-dark.png",
  placed(logoSvg("dark"), 512, 512),
  512,
)

for (const [name, contents] of outputs) {
  writeFileSync(join(mobile, name), contents)
  console.log(name)
}
