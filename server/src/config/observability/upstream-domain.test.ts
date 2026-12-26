import { boundHosts, classifyUpstreamDomain } from "./upstream-domain"

describe("classifyUpstreamDomain", () => {
  it.each([
    ["https://ensea.fr/feed", "ensea.fr"],
    ["ade.ensea.fr:8080", "ensea.fr"],
    ["HTTPS://ADE.UNIV-ROUEN.FR.:8443/feed", "univ-rouen.fr"],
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
    ["https://ADE.univ-tours.fr/jsp/feed", false, "ade.univ-tours.fr"],
    ["https://edt.school.example/feed", true, "edt.school.example"],
    ["https://edt.school.example/feed", false, "other"],
    ["https://ade.univ-tours.fr.example.test/feed", false, "other"],
    ["https://user:secret@edt.school.example/feed", true, "other"],
    ["https://93.184.216.34/feed", true, "other"],
    ["http://10.2.3.4/feed", true, "other"],
    ["not a host", true, "other"],
  ])("names %s (proven: %s) %s", (input, isProven, expected) => {
    expect(boundHosts()(input, isProven)).toBe(expected)
  })

  it("keeps the name of a host that gave a calendar once", () => {
    const hostOf = boundHosts()
    hostOf("https://edt.school.example/a", true)
    expect(hostOf("https://edt.school.example/b", false)).toBe(
      "edt.school.example",
    )
  })

  it("keeps a bounded number of hosts, and always the busiest ones", () => {
    const hostOf = boundHosts()
    const labels = new Set<string>()
    for (let i = 0; i < 2_000; i++)
      labels.add(hostOf(`https://s${i}.example.test/feed`, true))
    expect(labels.size).toBeLessThanOrEqual(300)
    expect(labels).toContain("other")
    expect(hostOf("https://ade.univ-tours.fr/feed", false)).toBe(
      "ade.univ-tours.fr",
    )
  })
})
