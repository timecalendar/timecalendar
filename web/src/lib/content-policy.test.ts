import { describe, expect, test } from "vitest"
import { contentPolicy } from "./content-policy"

const directives = (backendUrl: string, hotReload = false) =>
  new Map(
    contentPolicy({ nonce: "abc", backendUrl, hotReload })
      .split("; ")
      .map((directive) => {
        const [name = "", ...sources] = directive.split(" ")
        return [name, sources]
      }),
  )

describe("contentPolicy", () => {
  test("runs our own files and the marked scripts only", () => {
    expect(directives("https://api.example.com").get("script-src")).toEqual([
      "'self'",
      "'nonce-abc'",
    ])
  })

  test("lets the page call the backend it was given", () => {
    expect(
      directives("https://api.example.com:8443/v1").get("connect-src"),
    ).toEqual(["'self'", "https://api.example.com:8443"])
  })

  test.each([
    "",
    "not a url",
    "javascript:alert(1)",
    "https://*",
    "https://api.example.com;script-src",
    "https://api.example.com; script-src *",
    "https://api.example.com,default-src",
    "https://api.example.com\nscript-src *",
    "https://'unsafe-inline'",
  ])("never lets the backend URL %j add anything", (value) => {
    const names = [...directives("").keys()]
    const policy = directives(value)
    expect([...policy.keys()]).toEqual(names)
    expect(policy.get("connect-src")).toEqual(["'self'"])
  })

  test("adds only the web socket of hot reload in development", () => {
    const built = directives("https://api.example.com")
    const development = directives("https://api.example.com", true)
    expect(development.get("connect-src")).toEqual([
      ...(built.get("connect-src") ?? []),
      "ws:",
    ])
    development.delete("connect-src")
    built.delete("connect-src")
    expect(development).toEqual(built)
  })
})
