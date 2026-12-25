import { describe, expect, it } from "vitest"
import { rememberReturnAddress, returnToAppUrl } from "./returnToApp"

const ERROR_PAGE = "https://login.example.test/realms/timecalendar/broker/x"
const start = (redirectUri: string) =>
  rememberReturnAddress(
    `https://login.example.test/?${new URLSearchParams({ redirect_uri: redirectUri, state: "s1" })}`,
  )

describe("the way back to the app", () => {
  it.each([
    "fr.samuelprak.timecalendar://oauth/callback",
    "fr.samuelprak.timecalendar.dev://oauth/callback",
    "https://timecalendar.app/auth/callback",
    "https://preprod.timecalendar.app/auth/callback",
    "http://web.localhost:3000/auth/callback",
  ])("goes to %s", (redirectUri) => {
    start(redirectUri)
    expect(returnToAppUrl(ERROR_PAGE)).toBe(
      `${redirectUri}?error=access_denied&state=s1&iss=${encodeURIComponent("https://login.example.test/realms/timecalendar")}`,
    )
  })

  it.each([
    "https://timecalendar.app.example.test/",
    "https://eviltimecalendar.app/",
    "http://timecalendar.app/",
    "fr.example.timecalendar://oauth",
    "javascript:alert(1)//timecalendar.app",
    "not an address",
  ])("never goes to %s", (redirectUri) => {
    start(redirectUri)
    expect(returnToAppUrl(ERROR_PAGE)).toBeUndefined()
  })

  it("reads the address of the later pages too", () => {
    const data = btoa(
      JSON.stringify({ ru: "https://timecalendar.app/cb", st: "s2" }),
    )
    rememberReturnAddress(`https://login.example.test/?client_data=${data}`)
    expect(returnToAppUrl(ERROR_PAGE)).toContain("state=s2")
  })
  const answerOfGoogle = (redirectUri: string) => {
    const data = btoa(JSON.stringify({ ru: redirectUri, rt: "code", st: "s4" }))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "")
    return `https://login.example.test/realms/timecalendar/broker/google/endpoint?code=c&state=random.tab.app.${data}`
  }

  it("reads the address in the answer of Google, without a page before", () => {
    expect(
      returnToAppUrl(answerOfGoogle("https://timecalendar.app/auth/callback")),
    ).toContain(
      "https://timecalendar.app/auth/callback?error=access_denied&state=s4",
    )
  })

  it("never goes to another website from the answer of Google", () => {
    expect(
      returnToAppUrl(answerOfGoogle("https://eviltimecalendar.app/")),
    ).toBeUndefined()
  })
})
