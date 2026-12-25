import { hostOf, matchesHost } from "modules/fetch/strategies/match-host"

describe("matchesHost", () => {
  it.each([
    ["https://ade.example.fr/x.ics", true],
    ["https://ade.example.fr:8443/x.ics", true],
    ["webcal://ade.example.fr/x.ics", true],
    ["https://ADE.example.FR/x.ics", true],
    ["https://www.ade.example.fr/x.ics", true],
    ["https://other.example.fr/x.ics", false],
    ["https://notade.example.fr/x.ics", false],
    ["https://ade.example.fr.evil.com/x.ics", false],
    ["https://evil.com/x.ics?from=ade.example.fr", false],
    ["not a link", false],
  ])("%s: %s", (url, expected) => {
    expect(matchesHost(hostOf(url), "ade.example.fr")).toBe(expected)
  })

  it.each([
    ["planning-2026.example.fr", true],
    ["planning-2027.example.fr", true],
    ["planning-26-27.example.fr", true],
    ["planning-test.example.fr", false],
  ])("follows the server of each year: %s is %s", (host, expected) => {
    expect(matchesHost(host, "planning-*.example.fr")).toBe(expected)
  })
})
