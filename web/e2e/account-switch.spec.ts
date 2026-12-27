import { spawn } from "node:child_process"
import { once } from "node:events"
import { readdirSync, readFileSync } from "node:fs"
import { expect, test, type Page } from "@playwright/test"

// The sign-in switch (VITE_ACCOUNT_SIGN_IN) on the built server. Off, the
// website is the same as without accounts. On, it still offers nothing while our
// web server has no settings for a sign-in, or our API does not offer it.

const ASSETS = new URL("../.output/public/assets/", import.meta.url)
const SERVER = new URL("../.output/server/_ssr/", import.meta.url)

/** The built files that hold `text`: names of properties are kept. */
const filesWith = (text: string) =>
  readdirSync(ASSETS)
    .filter((name) => name.endsWith(".js"))
    .filter((name) =>
      readFileSync(new URL(name, ASSETS), "utf8").includes(text),
    )

/** Where the browser asks for a function of our web server, by the name in its file. */
const pathOfServerFn = (name: string) => {
  const ids = readdirSync(SERVER).flatMap((file) => {
    const text = readFileSync(new URL(file, SERVER), "utf8")
    const [, id] =
      new RegExp(`id: "(\\w+)",\\s+name: "${name}"`).exec(text) ?? []
    return id ? [`/_serverFn/${id}`] : []
  })
  expect(ids).toHaveLength(1)
  return ids[0]
}

/** Opens the empty calendar and its menu; returns the paths it asked for. */
const openMenu = async (page: Page, origin = "") => {
  const loaded: string[] = []
  page.on("request", (request) => loaded.push(new URL(request.url()).pathname))
  await page.goto(`${origin}/app`)
  await page.getByRole("button", { name: "Menu", exact: true }).click()
  await expect(
    page.getByRole("menuitemradio", { name: "Sombre" }),
  ).toBeVisible()
  await page.waitForLoadState("networkidle")
  return loaded
}

const expectNoAccount = async (page: Page, loaded: string[]) => {
  // The screens, the sync engine and what joins them.
  const screens = filesWith("prepareSignOut").map((name) => `/assets/${name}`)
  expect(screens.length).toBeGreaterThan(1)
  expect(loaded.some((path) => path.endsWith(".js"))).toBe(true)
  expect(loaded.filter((path) => screens.includes(path))).toEqual([])
  await expect(page.locator("body")).not.toContainText(
    /compte|synchronis|connect/i,
  )
}

test("the stand-in of the stories is not in the built website", () => {
  // The support code of its ready contents, and one of its functions.
  expect(filesWith("0D52-1F3A")).toEqual([])
  expect(filesWith("createStandInClient")).toEqual([])
})

test("off, the calendar offers no account and does not load its code", async ({
  page,
}) => {
  const loaded = await openMenu(page)
  expect(
    await page.evaluate(() => window.__TIMECALENDAR_ENV__),
  ).not.toHaveProperty("VITE_ACCOUNT_SIGN_IN")
  await expectNoAccount(page, loaded)
  // Our web server was only asked whether an event may repeat.
  expect(loaded.filter((path) => path.includes("_serverFn"))).toEqual([
    pathOfServerFn("readIsRepeatOffered"),
  ])
})

test("on without a login server, it says nothing either", async ({
  page,
}, testInfo) => {
  const origin = `http://127.0.0.1:${4400 + testInfo.workerIndex}`
  const server = spawn(process.execPath, [".output/server/index.mjs"], {
    env: {
      ...process.env,
      // As in production: with CI set, the server dies without a clean stop.
      CI: "",
      PORT: new URL(origin).port,
      HOST: "127.0.0.1",
      VITE_BACKEND_URL: "http://127.0.0.1:4199",
      VITE_FRONTEND_URL: origin,
      VITE_ACCOUNT_SIGN_IN: "on",
    },
  })
  let output = ""
  server.stdout.on("data", (chunk) => (output += String(chunk)))
  try {
    await expect.poll(() => output).toContain("Listening")
    const loaded = await openMenu(page, origin)
    expect(
      await page.evaluate(() => window.__TIMECALENDAR_ENV__),
    ).toHaveProperty("VITE_ACCOUNT_SIGN_IN", "on")
    await expectNoAccount(page, loaded)
  } finally {
    server.kill("SIGTERM")
    await once(server, "exit")
  }
})
