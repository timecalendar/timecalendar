import { boundHosts, classifyUpstreamDomain } from "./upstream-domain"

describe("classifyUpstreamDomain", () => {
  it.each([
    ["https://ensea.fr/feed", "ensea.fr"],
    ["ade.ensea.fr:8080", "ensea.fr"],
    ["HTTPS://ADE.UNIV-ROUEN.FR.:8443/feed", "univ-rouen.fr"],
    ["webcal://ade.ensea.fr/feed", "ensea.fr"],
    ["https://ensea.fr.example.test/feed", "custom"],
    ["https://notensea.fr/feed", "custom"],
    ["https://calendar.example.test/feed", "custom"],
    ["https://user:secret@ensea.fr/feed", "invalid"],
    ["ftp://ensea.fr/feed", "invalid"],
    ["not a host", "invalid"],
    ["http://localhost/feed", "invalid"],
    ["http://127.0.0.1/feed", "invalid"],
    ["http://10.2.3.4/feed", "invalid"],
    ["http://169.254.169.254/feed", "invalid"],
    ["http://[2606:4700:4700::1111]/feed", "custom"],
    ["http://[::]/feed", "invalid"],
    ["http://[::1]/feed", "invalid"],
    ["http://[fc00::1]/feed", "invalid"],
    ["http://[fd12:3456:789a::1]/feed", "invalid"],
    ["http://[fe80::1]/feed", "invalid"],
    ["http://[::ffff:127.0.0.1]/feed", "invalid"],
  ])("classifies %s as %s", (input, expected) => {
    expect(classifyUpstreamDomain(input)).toBe(expected)
  })
})

describe("boundHosts", () => {
  it.each([
    ["https://ADE.univ-tours.fr/jsp/feed", "ade.univ-tours.fr"],
    ["webcal://ade.univ-tours.fr/jsp/feed", "ade.univ-tours.fr"],
    ["https://ade.univ-tours.fr.example.test/feed", "other"],
    ["not a host", "other"],
  ])("names %s %s", (input, expected) => {
    expect(boundHosts()(input, false)).toBe(expected)
  })

  it("names a new host after 3 different links of it worked", () => {
    const hostOf = boundHosts()
    const url = "https://edt.school.example/feed?id="
    expect(hostOf(`${url}1`, true)).toBe("other")
    // The calendar of one person, again and again, also written in other ways.
    for (const same of [
      `${url}1`,
      `${url}1#cal`,
      ` ${url}1`,
      "webcal://edt.school.example/feed?id=1",
      "https://EDT.school.example:443/feed?id=1",
    ])
      expect(hostOf(same, true)).toBe("other")
    expect(hostOf(`${url}2`, true)).toBe("other")
    expect(hostOf(`${url}3`, false)).toBe("other")
    expect(hostOf(`${url}3`, true)).toBe("edt.school.example")
    expect(hostOf(`${url}4`, false)).toBe("edt.school.example")
  })

  it.each([
    "https://user:secret@ensea.fr/",
    "https://93.184.216.34/",
    "http://10.2.3.4/",
  ])("never names %s", (url) => {
    const hostOf = boundHosts()
    for (let i = 0; i < 5; i++) expect(hostOf(`${url}${i}`, true)).toBe("other")
  })

  it("keeps a bounded number of hosts, and always the known ones", () => {
    const hostOf = boundHosts()
    const labels = new Set<string>()
    for (let i = 0; i < 6_000; i++)
      labels.add(
        hostOf(`https://s${Math.floor(i / 3)}.example.test/${i}`, true),
      )
    expect(labels.size).toBeGreaterThan(200)
    expect(labels.size).toBeLessThanOrEqual(300)
    expect(labels).toContain("other")
    expect(hostOf("https://ade.univ-tours.fr/feed", false)).toBe(
      "ade.univ-tours.fr",
    )
  })
})
