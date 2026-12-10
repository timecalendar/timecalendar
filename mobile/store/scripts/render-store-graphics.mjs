#!/usr/bin/env node
// Draws the two Play Console graphics and frames every raw capture under
// screenshots/raw/ into the sizes App Store Connect and the Play Console take.
// Safe to run again: it rewrites its outputs and removes framed screenshots
// whose raw capture is gone. See mobile/store/README.md.
//
//   node store/scripts/render-store-graphics.mjs              # everything
//   node store/scripts/render-store-graphics.mjs graphics     # Play icon + feature graphic
//   node store/scripts/render-store-graphics.mjs screenshots  # framing only
//
// The feature graphic is drawn by headless Chromium: set CHROME to a Chrome,
// Chromium or chrome-headless-shell binary when none is found on its own.
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import {
  cornerColor,
  decodePng,
  encodeOpaquePng,
  fit,
  pad,
  resize,
} from "./png.mjs"

const store = join(dirname(fileURLToPath(import.meta.url)), "..")
const mobile = join(store, "..")

const BRAND_PINK = "#E91E63"
const LOCALE_FOLDERS = { en: "en-US", fr: "fr-FR" }

// One entry per device set the consoles ask for. `frame` returns the image at
// the console's size; the store test checks the same sizes.
const DEVICES = {
  iphone: {
    output: (folder) => join("app-store", folder, "iphone-6.9"),
    // App Store Connect, iPhone 6.9" display: 1320 × 2868 portrait.
    frame: (image) => fit(image, 1320, 2868),
  },
  ipad: {
    output: (folder) => join("app-store", folder, "ipad-13"),
    // App Store Connect, iPad 13" display: 2064 × 2752 portrait.
    frame: (image) => fit(image, 2064, 2752),
  },
  android: {
    output: (folder) => join("google-play", folder, "phone"),
    // Play Console phone screenshots: each side 320–3840 px and the long side
    // at most twice the short one. Pad the width, never crop the capture.
    frame: (image) => {
      const scale = Math.min(1, 3840 / Math.max(image.width, image.height))
      const scaled = resize(
        image,
        Math.round(image.width * scale),
        Math.round(image.height * scale),
      )
      const width = Math.max(scaled.width, Math.ceil(scaled.height / 2))
      const height = Math.max(scaled.height, Math.ceil(scaled.width / 2))
      return pad(scaled, width, height, cornerColor(scaled))
    },
  },
}

const pngsIn = (directory) =>
  existsSync(directory)
    ? readdirSync(directory)
        .filter((file) => file.endsWith(".png"))
        .sort()
    : []

function write(path, image) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, encodeOpaquePng(image))
  console.log(`${image.width}×${image.height}  ${path.slice(store.length + 1)}`)
}

function renderScreenshots() {
  let framed = 0
  for (const [device, { output, frame }] of Object.entries(DEVICES))
    for (const [language, folder] of Object.entries(LOCALE_FOLDERS)) {
      const rawDirectory = join(store, "screenshots", "raw", device, language)
      const outputDirectory = join(store, "screenshots", output(folder))
      const captures = pngsIn(rawDirectory)
      for (const stale of pngsIn(outputDirectory).filter(
        (file) => !captures.includes(file),
      ))
        rmSync(join(outputDirectory, stale))
      for (const file of captures) {
        const capture = decodePng(readFileSync(join(rawDirectory, file)))
        write(join(outputDirectory, file), frame(capture))
        framed++
      }
    }
  if (framed === 0)
    console.log(
      "No capture under store/screenshots/raw/: nothing to frame (see README.md).",
    )
}

function findChrome() {
  const candidates = [
    process.env.CHROME,
    ...[
      "google-chrome",
      "chromium",
      "chromium-browser",
      "chrome-headless-shell",
    ],
  ].filter(Boolean)
  for (const candidate of candidates)
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore" })
      return candidate
    } catch {
      // Not on PATH: try the next one.
    }
  const macChrome =
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  if (existsSync(macChrome)) return macChrome
  // Playwright's browser cache, which most machines with an E2E setup have.
  const cache = join(homedir(), ".cache", "ms-playwright")
  for (const entry of readdirSafe(cache).reverse())
    for (const [folder, binary] of [
      ["chrome-headless-shell-linux64", "chrome-headless-shell"],
      ["chrome-linux", "headless_shell"],
      ["chrome-linux64", "chrome"],
    ]) {
      const path = join(cache, entry, folder, binary)
      if (existsSync(path)) return path
    }
  throw new Error(
    "No Chrome found for the feature graphic. Set CHROME to a Chrome, Chromium or chrome-headless-shell binary.",
  )
}

function readdirSafe(directory) {
  return existsSync(directory) ? readdirSync(directory).sort() : []
}

function featureGraphicHtml() {
  const logo = readFileSync(join(mobile, "assets", "brand", "logo.png"))
  return `<!doctype html>
<meta charset="utf-8">
<style>
  html, body { margin: 0; background: ${BRAND_PINK}; }
  body {
    width: 1024px; height: 500px; display: flex; align-items: center;
    justify-content: center; gap: 56px;
    font-family: Roboto, Ubuntu, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif;
  }
  .tile {
    width: 232px; height: 232px; border-radius: 52px; background: #fff;
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 18px 40px rgba(136, 14, 79, 0.35);
  }
  .tile img { width: 176px; height: 176px; }
  h1 {
    margin: 0; color: #fff; font-size: 92px; font-weight: 700;
    letter-spacing: -1.5px;
  }
</style>
<div class="tile"><img alt="" src="data:image/png;base64,${logo.toString("base64")}"></div>
<h1>TimeCalendar</h1>
`
}

function renderGraphics() {
  const icon = decodePng(
    readFileSync(join(mobile, "assets", "images", "icon.png")),
  )
  write(join(store, "graphics", "play-icon-512.png"), resize(icon, 512, 512))

  const work = mkdtempSync(join(tmpdir(), "timecalendar-store-"))
  try {
    const html = join(work, "feature.html")
    const shot = join(work, "feature.png")
    writeFileSync(html, featureGraphicHtml())
    execFileSync(
      findChrome(),
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        "--window-size=1024,500",
        `--screenshot=${shot}`,
        `file://${html}`,
      ],
      { stdio: "ignore" },
    )
    const feature = decodePng(readFileSync(shot))
    if (feature.width !== 1024 || feature.height !== 500)
      throw new Error(
        `Chrome drew the feature graphic at ${feature.width}×${feature.height}, not 1024×500`,
      )
    write(join(store, "graphics", "feature-graphic.png"), feature)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

const what = process.argv[2] ?? "all"
if (!["all", "graphics", "screenshots"].includes(what)) {
  console.error("Usage: render-store-graphics.mjs [all|graphics|screenshots]")
  process.exit(1)
}
if (what !== "screenshots") renderGraphics()
if (what !== "graphics") renderScreenshots()
