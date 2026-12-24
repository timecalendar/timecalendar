import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  findSignedIn,
  PERSON_COOKIE,
  writeSignedIn,
} from "@/lib/session/signedIn"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  personOf,
  removeCookie,
  signInBrowser,
} from "../testing/tabs"
import { readSignedIn, removeSignedIn } from "./accountMarker"

beforeEach(() => {
  installBrowserLocks()
  window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "on" }
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await emptyBrowser()
})

describe("the cookie that says who is signed in", () => {
  it.each([true, false])("is read by the page, box ticked: %s", (keep) => {
    expect(readSignedIn()).toBeNull()
    signInBrowser("A", keep)
    expect(readSignedIn()).toMatchObject({
      person: personOf("A"),
      isLong: keep,
    })
  })

  it("names nobody while no account is offered", () => {
    signInBrowser("A")
    window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "off" }
    expect(readSignedIn()).toBeNull()
  })

  it("is removed for the sign-in that it was read for, and no other one", () => {
    signInBrowser("A")
    const { signIn } = readSignedIn()!
    signInBrowser("A")
    removeSignedIn(signIn)
    expect(readSignedIn()).not.toBeNull()
    removeSignedIn(readSignedIn()!.signIn)
    expect(document.cookie).toBe("")
  })

  it("names nobody in a browser without Web Locks", () => {
    signInBrowser("A")
    vi.stubGlobal("navigator", {})
    expect(readSignedIn()).toBeNull()
  })

  const RIGHT = writeSignedIn({
    person: personOf("A"),
    signIn: "x".repeat(43),
    isLong: true,
  })
  it.each([
    ["nothing", ""],
    ["another text", "A"],
    ["a part more", `${RIGHT}.1`],
    ["a part less", RIGHT.slice(0, -2)],
    ["another box", RIGHT.replace(/1$/, "2")],
    ["a name in clear", RIGHT.replace(personOf("A"), "student@example.org")],
  ])("names nobody with %s", (_, value) => {
    removeCookie()
    expect(findSignedIn(`a=b; ${PERSON_COOKIE}=${RIGHT}`)).not.toBeNull()
    expect(findSignedIn(`a=b; ${PERSON_COOKIE}=${value}`)).toBeNull()
  })
})
