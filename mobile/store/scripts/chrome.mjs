// Draws an HTML page into a PNG with headless Chromium, for the store graphics
// (render-store-graphics.mjs) and the brand rasters
// (scripts/render-brand-assets.mjs). Set CHROME to a Chrome, Chromium or
// chrome-headless-shell binary when none is found on its own.
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

let chrome

function findChrome() {
  if (process.env.CHROME) {
    // An explicit choice: fail on it, with its stderr, rather than quietly use
    // another browser.
    execFileSync(process.env.CHROME, ["--version"], {
      stdio: ["ignore", "ignore", "pipe"],
    })
    return process.env.CHROME
  }
  for (const candidate of [
    "google-chrome",
    "chromium",
    "chromium-browser",
    "chrome-headless-shell",
  ])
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
    "No Chrome found. Set CHROME to a Chrome, Chromium or chrome-headless-shell binary.",
  )
}

function readdirSafe(directory) {
  return existsSync(directory) ? readdirSync(directory).sort() : []
}

/**
 * Draws `html` at `width` × `height` CSS pixels, one device pixel each, in
 * sRGB. Whatever the page leaves unpainted stays transparent.
 * @returns {Buffer} the PNG bytes
 */
export function screenshotHtml(html, width, height) {
  chrome ??= findChrome()
  const work = mkdtempSync(join(tmpdir(), "timecalendar-chrome-"))
  try {
    const page = join(work, "page.html")
    const shot = join(work, "shot.png")
    writeFileSync(page, html)
    execFileSync(
      chrome,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        "--force-color-profile=srgb",
        "--default-background-color=00000000",
        `--window-size=${width},${height}`,
        `--screenshot=${shot}`,
        pathToFileURL(page).href,
      ],
      // Chrome's stderr ends up in the thrown error when it fails.
      { stdio: ["ignore", "ignore", "pipe"] },
    )
    return readFileSync(shot)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
