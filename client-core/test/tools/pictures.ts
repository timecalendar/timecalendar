// Draws the pictures of the guides, which the website and the phone app show:
// CHROME=<path to a Chromium> node test/tools/run.mjs pictures [name]...
//
// They are drawings of the screens of the schools, not screenshots: one spot to
// press per number, words only where the student has to read them.
import { execFileSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
  type GuidePicture,
  PICTURE_MARK_COLOR,
  pictureSize,
} from "../../src/import-recovery"

const W = 800
const H = 500
const SCALE = 1.5
const folder = fileURLToPath(new URL("../../pictures/", import.meta.url))
const font = pathToFileURL(
  join(
    folder,
    "../../design/node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2",
  ),
)

const INK = "#1f2733"
const MUTED = "#6b7585"
const LINE = "#dde2ea"
const BAR = "#cfd6e0"
const PALE = "#f3f5f9"
const BLUE = "#2f6fd0"
const MARK = PICTURE_MARK_COLOR

const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  r = 0,
  extra = "",
) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`
const outline = (
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke = LINE,
  width = 2,
  fill = "#fff",
) => rect(x, y, w, h, fill, r, `stroke="${stroke}" stroke-width="${width}"`)
const text = (
  x: number,
  y: number,
  words: string,
  size = 26,
  fill = INK,
  weight = 600,
  extra = "",
) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" ${extra}>${words}</text>`
const line = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke = LINE,
  width = 2,
) =>
  `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${stroke}" stroke-width="${width}"/>`
const icon = (
  x: number,
  y: number,
  size: number,
  path: string,
  color: string,
  width = 2,
) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`

const SHARE =
  '<circle cx="18" cy="5" r="3" fill="currentColor"/><circle cx="6" cy="12" r="3" fill="currentColor"/><circle cx="18" cy="19" r="3" fill="currentColor"/><path d="M8.6 10.5 15.4 6.5M8.6 13.5l6.8 4"/>'
const REFRESH = '<path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7"/>'
const CALENDAR =
  '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
const CALENDAR_OUT =
  '<path d="M20 9V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2M2 10h18M7 3v4M15 3v4M11 15h12M20 12l3 3-3 3"/>'
const PRINT = '<path d="M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z"/>'
const FEED =
  '<path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1.5"/>'
const MAIL =
  '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 6 9 7 9-7"/>'
const LINK =
  '<path d="M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 6M14 10a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 18"/>'

/** The spot to press: a ring, and its number on a corner. */
const press = (
  number: number | null,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 14,
) => {
  const cx = x + w
  const cy = y
  return `<g>${
    rect(x, y, w, h, "none", r, `stroke="${MARK}" stroke-width="6"`) +
    (number
      ? `<circle cx="${cx}" cy="${cy}" r="21" fill="${MARK}" stroke="#fff" stroke-width="4"/>` +
        text(
          cx,
          cy + 9,
          String(number),
          25,
          "#fff",
          800,
          'text-anchor="middle"',
        )
      : "")
  }</g>`
}

const COURSES = ["#cfe0fb", "#fbd9c4", "#cdeed6", "#e4d5f7", "#fbe7a8"]
/** A week with its classes, without any word. */
const week = (x: number, y: number, w: number, h: number, colors = COURSES) => {
  const days = 5
  const column = w / days
  const at = [
    [0, 0.08, 0.3],
    [0, 0.52, 0.26],
    [1, 0.24, 0.32],
    [2, 0.08, 0.22],
    [2, 0.44, 0.36],
    [3, 0.3, 0.26],
    [3, 0.66, 0.24],
    [4, 0.12, 0.4],
  ] as const
  return (
    Array.from({ length: days - 1 }, (_, i) =>
      line(x + column * (i + 1), y, x + column * (i + 1), y + h),
    ).join("") +
    at
      .map(
        ([day, top, height], i) =>
          rect(
            x + day * column + 5,
            y + top * h,
            column - 10,
            height * h,
            colors[i % colors.length] ?? BAR,
            7,
          ) +
          rect(
            x + day * column + 15,
            y + top * h + 13,
            column * 0.5,
            7,
            "#fff",
            3,
          ),
      )
      .join("")
  )
}

const adeTree = (x: number, y: number, rows: number, picked: number) =>
  Array.from({ length: rows }, (_, i) => {
    const left = x + (i > picked - 2 && i <= picked ? 22 : 0)
    const top = y + i * 46
    const on = i === picked
    return (
      outline(
        left,
        top,
        20,
        20,
        4,
        on ? BLUE : "#9aa5b5",
        2.5,
        on ? BLUE : "#fff",
      ) +
      (on
        ? `<path d="m${left + 4} ${top + 10} 4 5 8-9" stroke="#fff" stroke-width="3" fill="none"/>`
        : "") +
      rect(left + 32, top + 5, 74 + ((i * 37) % 32), 10, BAR, 5)
    )
  }).join("")

/** ADE with a rail of icons, and the share icon at the top. */
const adeShare = (steps: boolean) =>
  rect(0, 0, W, H, "#fff") +
  rect(0, 0, 84, H, PALE) +
  rect(0, 0, 84, 92, BLUE) +
  icon(26, 20, 32, CALENDAR, "#fff") +
  rect(20, 64, 44, 8, "#fff", 4) +
  icon(26, 118, 32, '<path d="M4 6h16M4 12h16M4 18h10"/>', MUTED) +
  rect(20, 160, 44, 8, BAR, 4) +
  line(84, 0, 84, H) +
  rect(106, 32, 130, 14, "#9aa5b5", 7) +
  adeTree(108, 96, 8, 3) +
  line(284, 0, 284, H) +
  line(284, 100, W, 100) +
  icon(
    steps ? 432 : 560,
    32,
    38,
    SHARE.replaceAll("currentColor", INK),
    INK,
    2.4,
  ) +
  icon(steps ? 510 : 620, 34, 34, REFRESH, MUTED, 2.4) +
  (steps ? rect(580, 44, 110, 14, BAR, 7) : "") +
  `<circle cx="752" cy="50" r="22" fill="${LINE}"/>` +
  week(290, 112, W - 296, H - 120) +
  (steps
    ? outline(384, 116, 312, 196, 12, "#c3cbd7") +
      text(412, 167, "Agenda", 30, INK, 700) +
      text(412, 228, "PDF", 28, MUTED, 500) +
      text(412, 282, "Générer une URL", 28, MUTED, 500) +
      press(1, 418, 24, 66, 54) +
      press(2, 394, 126, 292, 60)
    : "")

const ADE_LINK = "/jsp/custom/modules/plannings/"

/** The window of ADE that shows the link. */
const adeCopy = () =>
  rect(0, 0, W, H, "#d9dee7") +
  outline(40, 74, 720, 352, 16, "#c3cbd7") +
  text(80, 144, "Export de l’Agenda", 34, INK, 700) +
  rect(80, 182, 640, 92, PALE, 10) +
  text(102, 219, "https://ade.votre-ecole.fr", 25, BLUE, 500) +
  text(102, 255, `${ADE_LINK}…`, 25, BLUE, 700) +
  rect(492, 322, 228, 66, "#dfe9f9", 8) +
  text(606, 364, "Copier le lien", 28, BLUE, 700, 'text-anchor="middle"') +
  press(3, 484, 314, 244, 82)

const TEAL = "#3a7d9c"
const oldCourses = [
  "#c4b8f3",
  "#f3c096",
  "#b5f7bd",
  "#f48bb8",
  "#9bd0ef",
  "#f9f9cf",
]

/** ADE with folders on the left, and a row of icons under them. */
const adeExport = (steps: boolean) => {
  const icons = [PRINT, CALENDAR_OUT, FEED]
  return (
    rect(0, 0, W, H, "#5b92ad") +
    rect(14, 14, 226, 34, TEAL) +
    rect(20, 20, 130, 22, "#fff") +
    rect(14, 56, 226, 346, "#f3fafe") +
    Array.from({ length: 8 }, (_, i) => {
      const x = 30 + (i % 4) * 14
      const y = 72 + i * 41
      return (
        (i === 3 ? rect(14, y - 9, 226, 40, "#ffe7bd") : "") +
        `<path d="M${x} ${y}h11l4 5h15v17h-30z" fill="#f2d534"/>` +
        rect(x + 42, y + 7, 80, 10, BAR, 5)
      )
    }).join("") +
    rect(14, 412, 226, 74, TEAL) +
    icons
      .map((path, i) => icon(32 + i * 72, 430, 40, path, "#fff", 2))
      .join("") +
    rect(256, 14, W - 270, 30, "#b3cae2") +
    rect(256, 44, W - 270, 398, "#fff") +
    week(258, 48, W - 274, 390, oldCourses) +
    rect(256, 452, W - 270, 34, "#fdc7a1") +
    (steps ? press(1, 92, 418, 64, 62, 10) : "")
  )
}

/** The window of ADE that makes the link. */
const adeGenerate = () =>
  rect(0, 0, W, H, "#d9dee7") +
  outline(40, 28, 720, 444, 14, "#2089a0", 3) +
  `<path d="M40 86V42a14 14 0 0 1 14-14h692a14 14 0 0 1 14 14v44z" fill="#2089a0"/>` +
  text(68, 67, "Export ICalendar ou VCalendar", 27, "#fff", 700) +
  text(80, 140, "Date de début", 25, INK, 600) +
  outline(80, 156, 250, 54, 8, "#aab4c2") +
  text(98, 193, "01/09", 27, INK, 600) +
  text(400, 140, "Date de fin", 25, INK, 600) +
  outline(400, 156, 250, 54, 8, "#aab4c2") +
  text(418, 193, "31/08", 27, INK, 600) +
  rect(80, 262, 92, 56, "#e8ebf0", 8) +
  text(126, 300, "Ok", 26, MUTED, 600, 'text-anchor="middle"') +
  rect(200, 262, 210, 56, "#e8ebf0", 8, 'stroke="#aab4c2" stroke-width="2"') +
  text(305, 300, "Générer URL", 27, INK, 700, 'text-anchor="middle"') +
  text(80, 402, `…${ADE_LINK}…`, 26, BLUE, 700) +
  line(80, 412, 520, 412, BLUE, 2.5) +
  press(2, 190, 252, 230, 76) +
  press(3, 64, 364, 500, 66)

/** Hyperplanning: the calendar icon at the top right of the timetable. */
const hyperplanning = (steps: boolean) =>
  rect(0, 0, W, H, "#fdf5ee") +
  rect(0, 0, W, 52, "#3d4a57") +
  [24, 150, 276].map((x) => rect(x, 20, 92, 12, "#aeb8c2", 6)).join("") +
  rect(0, 52, W, 66, "#e5dad2") +
  rect(24, 78, 170, 14, "#b9aca2", 7) +
  outline(512, 62, 46, 46, 6, "#b9aca2") +
  rect(512, 62, 46, 14, MARK, 4) +
  text(535, 101, "17", 22, INK, 800, 'text-anchor="middle"') +
  [598, 660, 722]
    .map((x) =>
      icon(x, 68, 34, '<path d="M4 6h16M4 12h16M4 18h16"/>', "#7d7067", 2.4),
    )
    .join("") +
  week(8, 130, W - 16, H - 138, ["#a9f0c1", "#f7c7d4", "#bcd8f7", "#fbe7a8"]) +
  (steps
    ? outline(120, 176, 640, 278, 12, "#b9aca2", 3) +
      `<path d="M120 228v-40a12 12 0 0 1 12-12h616a12 12 0 0 1 12 12v40z" fill="#5f666e"/>` +
      text(144, 212, "Export au format iCal", 27, "#fff", 700) +
      `<circle cx="160" cy="276" r="13" fill="#fff" stroke="${BLUE}" stroke-width="3"/><circle cx="160" cy="276" r="7" fill="${BLUE}"/>` +
      text(190, 285, "Toutes les semaines publiées", 26, INK, 600) +
      outline(148, 340, 584, 66, 6, "#aab4c2") +
      text(168, 382, "https://…/Telechargements/ical/…", 27, BLUE, 700) +
      press(1, 500, 52, 70, 66) +
      press(2, 138, 330, 604, 86)
    : "")

/** The page of Celcat that sends the link, then the message. */
const celcatMail = () =>
  rect(0, 0, W, H, PALE) +
  rect(0, 0, W, 70, "#1f4e79") +
  text(32, 46, "CELCAT iCalendar Feed", 29, "#fff", 700) +
  outline(32, 100, 736, 176, 12, "#c3cbd7") +
  text(60, 148, "M’abonner", 29, INK, 700) +
  text(60, 217, "Email", 27, INK, 600) +
  outline(156, 178, 420, 62, 8, "#aab4c2") +
  text(176, 218, "prenom.nom@…", 26, MUTED, 500) +
  rect(600, 178, 140, 62, "#1f4e79", 8) +
  rect(630, 203, 80, 12, "#fff", 6) +
  press(1, 148, 170, 436, 78) +
  outline(32, 312, 736, 156, 12, "#c3cbd7") +
  icon(58, 344, 84, MAIL, BLUE, 1.6) +
  rect(176, 352, 190, 14, "#9aa5b5", 7) +
  text(176, 426, "https://…/ical/….ics", 29, BLUE, 700) +
  line(176, 436, 474, 436, BLUE, 2.5) +
  press(2, 160, 386, 336, 64)

const celcatScreen = () =>
  rect(0, 0, W, H, "#fff") +
  rect(0, 0, W, 60, "#1f4e79") +
  rect(24, 24, 120, 14, "#fff", 7) +
  rect(0, 60, 200, H - 60, PALE) +
  rect(24, 90, 110, 12, "#9aa5b5", 6) +
  outline(24, 116, 152, 40, 6, "#c3cbd7") +
  [190, 226, 262, 298].map((y) => rect(24, y, 130, 10, BAR, 5)).join("") +
  rect(216, 74, 60, 34, "#1f4e79", 6) +
  rect(286, 74, 60, 34, LINE, 6) +
  rect(420, 84, 150, 14, "#9aa5b5", 7) +
  rect(660, 74, 120, 34, LINE, 6) +
  line(200, 124, W, 124) +
  week(206, 128, W - 212, H - 134, ["#8fc7e8", "#f2a65a", "#8fd19e", "#e88fa2"])

/** Celcat with menus: a list of groups at the top left, then the week. */
const celcatList = () =>
  rect(0, 0, W, H, "#fff") +
  rect(0, 0, W, 46, "#0b6a9c") +
  [24, 150, 276, 402].map((x) => rect(x, 17, 96, 12, "#fff", 6)).join("") +
  rect(24, 70, 120, 12, "#9aa5b5", 6) +
  outline(24, 92, 330, 46, 6, "#8593a6", 3) +
  rect(42, 110, 150, 10, BAR, 5) +
  rect(312, 95, 39, 40, BLUE, 4) +
  `<path d="m324 110 8-8 8 8M324 120l8 8 8-8" stroke="#fff" stroke-width="3" fill="none"/>` +
  line(0, 164, W, 164) +
  week(24, 176, W - 48, H - 190, ["#a8d8ec", "#f6d58a", "#bfe3b4", "#f0b9c4"])

/** The same Celcat: all the weeks, then the link above the list. */
const celcatListSteps = () =>
  rect(0, 0, W, H, "#fff") +
  rect(0, 0, W, 46, "#0b6a9c") +
  [24, 150, 276, 402].map((x) => rect(x, 17, 96, 12, "#fff", 6)).join("") +
  rect(24, 92, 180, 14, "#9aa5b5", 7) +
  text(252, 111, "ICS", 31, BLUE, 700) +
  line(252, 121, 304, 121, BLUE, 2.5) +
  outline(24, 160, 440, 62, 6, "#8593a6", 3) +
  text(44, 200, "Toutes les semaines", 27, INK, 600) +
  rect(420, 163, 41, 56, BLUE, 4) +
  `<path d="m432 186 8-8 8 8M432 197l8 8 8-8" stroke="#fff" stroke-width="3" fill="none"/>` +
  line(0, 252, W, 252) +
  week(24, 262, W - 48, 230, ["#a8d8ec", "#f6d58a", "#bfe3b4", "#f0b9c4"]) +
  press(1, 14, 150, 460, 82) +
  press(2, 232, 74, 92, 60)

/** NetYPareo: the link under the timetable. */
const ypareo = (steps: boolean) =>
  rect(0, 0, W, H, "#fff") +
  rect(0, 0, W, 60, "#e8622c") +
  rect(28, 23, 120, 14, "#fff", 7) +
  [520, 610, 700].map((x) => rect(x, 24, 64, 12, "#f8c3ab", 6)).join("") +
  week(24, 74, W - 48, steps ? 250 : 400, [
    "#fbd9c4",
    "#d5e4f7",
    "#e5efc8",
    "#f3d5ea",
  ]) +
  (steps
    ? outline(24, 352, W - 48, 118, 12, "#c3cbd7", 2, PALE) +
      icon(48, 390, 42, CALENDAR, MUTED, 2) +
      rect(112, 378, 240, 12, "#9aa5b5", 6) +
      text(112, 438, "https://…/planning/…", 29, BLUE, 700) +
      line(112, 448, 424, 448, BLUE, 2.5) +
      press(1, 98, 402, 344, 58)
    : line(24, 486, W - 24, 486))

/** Any other site: one of these words near the timetable. */
const other = () =>
  rect(0, 0, W, H, "#fff") +
  rect(0, 0, W, 62, "#3d4a57") +
  rect(28, 24, 150, 14, "#aeb8c2", 7) +
  week(8, 170, W - 16, H - 178) +
  rect(0, 62, W, 98, PALE) +
  rect(28, 104, 130, 14, "#9aa5b5", 7) +
  outline(208, 82, 118, 58, 29, "#aab4c2") +
  text(267, 120, "iCal", 27, INK, 700, 'text-anchor="middle"') +
  outline(346, 82, 172, 58, 29, "#aab4c2") +
  text(432, 120, "Exporter", 27, INK, 700, 'text-anchor="middle"') +
  outline(538, 82, 210, 58, 29, "#aab4c2") +
  icon(554, 96, 30, LINK, INK, 2.2) +
  text(592, 120, "S’abonner", 27, INK, 700) +
  press(null, 194, 70, 568, 82, 40)

const PICTURES: Record<GuidePicture, string> = {
  "ade-share": adeShare(true),
  "ade-copy": adeCopy(),
  "ade-export": adeExport(true),
  "ade-generate": adeGenerate(),
  hyperplanning: hyperplanning(true),
  "celcat-mail": celcatMail(),
  "celcat-list": celcatListSteps(),
  ypareo: ypareo(true),
  other: other(),
  "screen-ade-share": adeShare(false),
  "screen-ade-export": adeExport(false),
  "screen-hyperplanning": hyperplanning(false),
  "screen-celcat": celcatScreen(),
  "screen-celcat-list": celcatList(),
  "screen-ypareo": ypareo(false),
}

/** Where the part to keep starts. Its height is the size of the picture. */
const TOPS: Partial<Record<GuidePicture, number>> = {
  "ade-copy": 55,
  "ade-export": 180,
  "ade-generate": 14,
}

/** The same drawing on a dark page: only the marks keep their colour. */
const MARKS = /<g>.*?<\/g>/gsu
const inDark = (drawing: string) =>
  `<g style="filter:invert(.86) hue-rotate(180deg)">${drawing.replaceAll(MARKS, "")}</g>${(drawing.match(MARKS) ?? []).join("")}`

const chrome = process.env.CHROME
if (!chrome) throw new Error("CHROME is the path of a Chromium")
const work = mkdtempSync(join(tmpdir(), "import-pictures-"))
const asked = process.argv.slice(3)
for (const name of Object.keys(PICTURES) as GuidePicture[]) {
  if (asked.length > 0 && !asked.includes(name)) continue
  const { width, height } = pictureSize(name)
  for (const [file, drawing] of [
    [name, PICTURES[name]],
    [`${name}-dark`, inDark(PICTURES[name])],
  ] as const) {
    const page = join(work, `${file}.html`)
    writeFileSync(
      page,
      `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Jakarta;src:url("${font.href}");font-weight:200 800}*{margin:0}svg{display:block;font-family:Jakarta}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 ${TOPS[name] ?? 0} ${width} ${height}">${drawing}</svg>`,
    )
    execFileSync(
      chrome,
      [
        "--headless",
        "--hide-scrollbars",
        `--window-size=${width},${height}`,
        `--force-device-scale-factor=${SCALE}`,
        "--virtual-time-budget=1000",
        `--screenshot=${join(folder, `${file}.png`)}`,
        pathToFileURL(page).href,
      ],
      { stdio: "ignore" },
    )
  }
}
