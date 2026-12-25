import { matchHost } from "modules/fetch/strategies/match-host"

describe("matchHost", () => {
  it.each([
    ["https://ade.example.fr/x.ics", true],
    ["webcal://ade.example.fr/x.ics", true],
    ["https://ADE.example.FR/x.ics", true],
    ["https://www.ade.example.fr/x.ics", true],
    ["https://other.example.fr/x.ics", false],
    ["https://notade.example.fr/x.ics", false],
    ["https://ade.example.fr.evil.com/x.ics", false],
    ["https://evil.com/ade.example.fr", false],
    ["not a link", false],
  ])("%s: %s", (url, expected) => {
    expect(matchHost("ade.example.fr")({ source: { url } })).toBe(expected)
  })
})
