import { spawn } from "node:child_process"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import { expect, test, type Page } from "@playwright/test"

// The Content Security Policy (src/lib/content-policy.ts) on the built server:
// it breaks no page, and it stops an injected script.

const MOCK_BACKEND_URL = "http://127.0.0.1:4199"
const POLICY_HEADER = "content-security-policy"

/** Addresses to open for each route with a parameter. */
const EXAMPLES: Record<string, string[]> = {
  "/ecoles/$seoSlug": ["/ecoles/insa-lyon"],
  "/universites/$seoSlug": ["/universites/lyon-1"],
  "/assistants/$assistantName/": ["/assistants/select", "/assistants/ade"],
  "/assistants/$assistantName/steps/$step": [
    "/assistants/ade/steps/1",
    "/assistants/celcat/steps/0",
    "/assistants/generic/steps/0",
    "/assistants/hplanning/steps/0",
  ],
}
/** Routes that never answer with a page. */
const WITHOUT_PAGE = ["/csp-report", "/auth/sign-in", "/auth/callback"]

// Read from the route tree that the build generates, so a new page is checked
// without anyone adding it here.
const routePaths = () => {
  const tree = readFileSync(
    new URL("../src/routeTree.gen.ts", import.meta.url),
    "utf8",
  )
  const union = /fullPaths:((?:\s*\|?\s*'[^']+')+)/.exec(tree)?.[1] ?? ""
  return [...union.matchAll(/'([^']+)'/g)].flatMap(([, path]) => path ?? [])
}

const pagePaths = [
  ...new Set(
    routePaths()
      .filter((path) => !WITHOUT_PAGE.includes(path))
      .flatMap((path) => EXAMPLES[path] ?? [path.replace(/(.)\/$/, "$1")]),
  ),
  "/une-page-inconnue",
  "/ecoles/une-ecole-inconnue",
]

/** Everything the browser complains about: violations, errors, hydration. */
const watchProblems = async (page: Page) => {
  const problems: string[] = []
  await page.exposeBinding("reportProblem", (_source, problem: string) => {
    problems.push(problem)
  })
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const { reportProblem } = window as unknown as {
        reportProblem: (problem: string) => void
      }
      reportProblem(`${event.effectiveDirective} ${event.blockedURI}`)
    })
  })
  page.on("pageerror", (error) => problems.push(error.message))
  page.on("console", (message) => {
    if (!["error", "warning"].includes(message.type())) return
    // The browser's own line about a page that answers 404 on purpose.
    if (/status of 404/.test(message.text())) return
    problems.push(message.text())
  })
  return problems
}

const openHydrated = async (page: Page, path: string) => {
  const response = await page.goto(path)
  await page.waitForFunction(() =>
    Object.keys(document).some((key) => key.startsWith("__reactContainer")),
  )
  // Time to settle, not a condition: Firefox sometimes never says it is idle.
  await page
    .waitForLoadState("networkidle", { timeout: 3000 })
    .catch(() => undefined)
  return response
}

test.describe("Content policy: pages", () => {
  test("every route is listed with an address to open", () => {
    expect(pagePaths).toContain("/app")
    expect(pagePaths.filter((path) => path.includes("$"))).toEqual([])
  })

  for (const path of pagePaths) {
    test(`${path} works, in light and dark`, async ({ page }) => {
      const problems = await watchProblems(page)
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme })
        const response = await openHydrated(page, path)
        expect(response?.headers()[POLICY_HEADER]).toContain("script-src")
        // Set by the inline script that runs before the first paint.
        await expect(page.locator("html")).toHaveAttribute(
          `data-${colorScheme}`,
          "",
        )
      }
      expect(problems).toEqual([])
    })
  }

  test("the calendar works with data, in dark mode and printed", async ({
    page,
  }) => {
    const problems = await watchProblems(page)
    await page.emulateMedia({ colorScheme: "dark" })
    await openHydrated(page, "/app")
    await page.getByRole("button", { name: /Importer un lien iCal/i }).click()
    const dialog = page.getByRole("dialog", { name: /Ajouter un calendrier/i })
    await dialog
      .getByRole("textbox", { name: /Lien iCal/i })
      .fill("https://ent.example.com/l3-info.ics")
    await dialog
      .getByRole("button", { name: /Importer le calendrier/i })
      .click()
    const course = page.locator("main").getByText("TP Compilation").first()
    await expect(course).toBeVisible()
    await course.click()
    await expect(
      page.getByRole("dialog").getByText("Labo Info 3"),
    ).toBeVisible()
    await page.keyboard.press("Escape")

    await page.reload()
    await expect(course).toBeVisible()

    await page.emulateMedia({ media: "print" })
    await expect(course).toBeHidden()
    await expect(
      page.getByText("TP Compilation").filter({ visible: true }).first(),
    ).toBeVisible()
    expect(problems).toEqual([])
  })

  test("moving between pages loads their code and calls the backend", async ({
    page,
  }) => {
    // The mock backend sends no CORS headers; the real one does.
    await page.route(`${MOCK_BACKEND_URL}/**`, async (route) => {
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
      }
      if (route.request().method() === "OPTIONS")
        return route.fulfill({ status: 204, headers })
      const response = await route.fetch()
      return route.fulfill({ response, headers })
    })
    const problems = await watchProblems(page)
    await openHydrated(page, "/about")
    await page.evaluate(() => Object.assign(window, { sameDocument: true }))

    for (const [path, content] of [
      ["/ecoles", "INSA Lyon"],
      ["/guides", ""],
      ["/support", ""],
    ] as const) {
      await page.locator(`a[href="${path}"]`).first().click()
      await expect(page).toHaveURL(path)
      await expect(page.locator("h1")).toBeVisible()
      if (content) await expect(page.getByText(content)).toBeVisible()
    }
    expect(await page.evaluate(() => "sameDocument" in window)).toBe(true)
    expect(problems).toEqual([])
  })

  test("shows the school logos, and no image from elsewhere", async ({
    page,
  }) => {
    await page.route("https://**/logo.svg", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      }),
    )
    await openHydrated(page, "/about")
    const loads = (origin: string) =>
      page.evaluate(
        (src) =>
          new Promise<boolean>((resolve) => {
            const image = new Image()
            image.addEventListener("load", () => resolve(true))
            image.addEventListener("error", () => resolve(false))
            image.src = src
          }),
        `${origin}/logo.svg`,
      )
    expect(
      await loads("https://timecalendar-public.fra1.digitaloceanspaces.com"),
    ).toBe(true)
    expect(await loads("https://images.example.com")).toBe(false)
  })
})

test("every answer has a nonce of its own and no public cache", async ({
  request,
}) => {
  const answers = await Promise.all([request.get("/"), request.get("/")])
  const nonces = answers.map((answer) => {
    const policy = answer.headers()[POLICY_HEADER] ?? ""
    expect(policy).not.toContain("unsafe-eval")
    // Development only.
    expect(policy).not.toContain("ws:")
    expect(answer.headers()["cache-control"] ?? "").not.toMatch(
      /public|max-age/,
    )
    return /script-src 'self' 'nonce-([\w+/=]{24})';/.exec(policy)?.[1]
  })
  expect(nonces[0]).toBeTruthy()
  expect(nonces[1]).toBeTruthy()
  expect(nonces[0]).not.toBe(nonces[1])
})

test.describe("Content policy: injected scripts", () => {
  /** Injects scripts in four ways; returns the ones that ran. */
  const runAttacks = async (page: Page, { policy }: { policy: boolean }) => {
    await page.route("https://scripts.example.com/**", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: "ran.push('other host')",
      }),
    )
    await page.route("**/about", async (route) => {
      const response = await route.fetch()
      const headers = response.headers()
      if (!policy) delete headers[POLICY_HEADER]
      const body = (await response.text()).replace(
        "<body>",
        "<body><script>window.ran = ['inline']</script>",
      )
      await route.fulfill({ response, headers, body })
    })
    await openHydrated(page, "/about")
    await page.evaluate(async () => {
      const page = window as unknown as { ran?: string[] }
      page.ran ??= []
      const host = document.createElement("div")
      document.body.append(host)
      host.innerHTML = `
        <img src="data:," onerror="ran.push('onerror')">
        <a href="javascript:void ran.push('link')">link</a>`
      host.querySelector("a")?.click()
      const script = document.createElement("script")
      script.src = "https://scripts.example.com/x.js"
      await new Promise((resolve) => {
        script.addEventListener("load", resolve)
        script.addEventListener("error", resolve)
        document.body.append(script)
      })
      await new Promise((resolve) => setTimeout(resolve, 200))
    })
    const ran = await page.evaluate(
      () => (window as unknown as { ran: string[] }).ran,
    )
    return ran.toSorted()
  }

  test("none of them runs", async ({ page }) => {
    expect(await runAttacks(page, { policy: true })).toEqual([])
  })

  // Proves that the test above depends on the header, not on a broken attack.
  test("all of them run without the header", async ({ page }) => {
    expect(await runAttacks(page, { policy: false })).toEqual([
      "inline",
      "link",
      "onerror",
      "other host",
    ])
  })
})

// Cloudflare replaces the mail addresses of the HTML, and adds a script of our
// own origin that puts them back.
test("the script that Cloudflare adds for mail addresses runs", async ({
  page,
}) => {
  const src = "/cdn-cgi/scripts/x/cloudflare-static/email-decode.min.js"
  await page.route(`**${src}`, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.mailAddressesShown = true",
    }),
  )
  await page.route("**/about", async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace(
      "</body>",
      `<script data-cfasync="false" src="${src}"></script></body>`,
    )
    await route.fulfill({ response, body })
  })
  await openHydrated(page, "/about")
  expect(await page.evaluate(() => "mailAddressesShown" in window)).toBe(true)
})

test("a report leaves a count in the log, and nothing of the address", async ({
  page,
}, testInfo) => {
  const token = "secret-calendar-token"
  const port = 4300 + testInfo.workerIndex
  const origin = `http://127.0.0.1:${port}`
  const server = spawn(process.execPath, [".output/server/index.mjs"], {
    env: {
      ...process.env,
      // As in production: with CI set, the server dies without a clean stop.
      CI: "",
      PORT: String(port),
      HOST: "127.0.0.1",
      VITE_BACKEND_URL: MOCK_BACKEND_URL,
      VITE_FRONTEND_URL: origin,
    },
  })
  let output = ""
  server.stdout.on("data", (chunk) => (output += String(chunk)))
  server.stderr.on("data", (chunk) => (output += String(chunk)))
  try {
    await expect.poll(() => output).toContain("Listening")
    const report = page.waitForResponse(`${origin}/csp-report`)
    await page.goto(`${origin}/about?token=${token}`)
    await page.evaluate((secret) => {
      const image = new Image()
      image.src = `https://images.example.com/${secret}.png`
    }, token)
    const response = await report
    expect(response.status()).toBe(204)
    expect(response.request().postData()).toContain(token)
  } finally {
    server.kill("SIGTERM")
    await once(server, "exit")
  }
  expect(output).toContain('"counts":{"img-src":1}')
  expect(output).not.toContain(token)
  expect(output).not.toContain("example.com")
  expect(output).not.toContain("Mozilla")
})
