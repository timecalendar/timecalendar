import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  expiredSessionCookies,
  sessionCookies,
} from "@/lib/session/cookies.server"
import { ALICE, sessionFixtures } from "@/lib/session/testing/sessionFixtures"
import type * as DeletionOnServer from "./accountDeletion.server"
import {
  deleteAccountFn,
  getDeletionState,
  signOutFn,
} from "./accountDeletionServerFns"

const browser = vi.hoisted(() => ({
  request: new Request("https://site.example.test"),
  cookies: [] as unknown[],
}))
vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => browser.request,
  setResponseHeader: (name: string, value: unknown) => {
    if (name === "Set-Cookie") browser.cookies.push(value)
  },
}))
vi.mock("@/lib/session/services.server", () => ({
  getSessionServices: () => services,
}))
vi.mock("./accountDeletion.server", async (importOriginal) => ({
  ...(await importOriginal<typeof DeletionOnServer>()),
  // Our API said yes.
  deleteAccount: () => Promise.resolve({ status: "deleted", apple: "skipped" }),
}))

const { sessions, signedIn, services } = sessionFixtures()

/** What the browser asks with, as a page that loads or not. */
const come = (id: string, mode: "navigate" | "cors") => {
  const cookie = sessionCookies(id, ALICE, true)
    .map((line) => line.split(";")[0])
    .join("; ")
  // A page of a browser cannot write these headers: a test can.
  const headers = new Map([
    ["cookie", cookie],
    ["sec-fetch-mode", mode],
  ])
  browser.request = {
    headers: { get: (name: string) => headers.get(name) ?? null },
  } as unknown as Request
}

beforeEach(() => {
  browser.cookies = []
})

describe("an answer that can come after the next sign-in of this browser", () => {
  it("of a sign-out clears no cookie", async () => {
    come(await sessions.start(signedIn(), true, null), "cors")
    expect(await signOutFn({ data: { person: ALICE } })).toBe("signedOut")
    expect(browser.cookies).toEqual([])
  })

  it("of a deletion clears no cookie", async () => {
    come(await sessions.start(signedIn(), true, null), "cors")
    const data = { person: ALICE, account: crypto.randomUUID() }
    const result = await deleteAccountFn({
      data: { ...data, withApple: false },
    })
    expect(result).toMatchObject({ status: "deleted" })
    expect(browser.cookies).toEqual([])
  })

  it.each([
    ["cors", []],
    ["navigate", [expiredSessionCookies()]],
  ] as const)(
    "about a session that is over clears it for a page that loads alone: %s",
    async (mode, cookies) => {
      come("a-session-that-is-over", mode)
      expect(await getDeletionState()).toEqual({ status: "signedOut" })
      expect(browser.cookies).toEqual(cookies)
    },
  )
})
