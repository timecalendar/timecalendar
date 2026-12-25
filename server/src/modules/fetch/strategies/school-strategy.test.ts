import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { ReplaceUrlRenamer } from "modules/fetch/renamers/replace-url-renamer"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

describe("SchoolStrategy", () => {
  describe("transformUrl", () => {
    it("should transform the url", () => {
      const strategy = new SchoolStrategy({
        school: "generic",
        urlRenamers: [new ReplaceUrlRenamer("rename1", "rename2")],
        eventPipes: [],
      })

      const url = strategy.transformUrl("http://rename1", "generic")

      expect(url).toBe("http://rename2")
    })

    it("should use all url renamers", () => {
      const strategy = new SchoolStrategy({
        school: "generic",
        urlRenamers: [
          new ReplaceUrlRenamer("rename1", "rename2"),
          new ReplaceUrlRenamer("rename3", "rename4"),
        ],
        eventPipes: [],
      })

      const url = strategy.transformUrl("http://rename1/rename3", "generic")

      expect(url).toBe("http://rename2/rename4")
    })

    it("should not use specific renamers for another school", () => {
      const strategy = new SchoolStrategy({
        school: "generic",
        urlRenamers: [
          new ReplaceUrlRenamer("rename1", "rename2"),
          {
            renamer: new ReplaceUrlRenamer("rename3", "rename4"),
            onlyThisSchool: true,
          },
        ],
        eventPipes: [],
      })

      const url = strategy.transformUrl("http://rename1/rename3", "rouen")

      expect(url).toBe("http://rename2/rename3")
    })
  })

  describe("isMatchingSchool", () => {
    it("matches the school by its code only", () => {
      const strategy = new SchoolStrategy({ school: "academiaschool" })

      expect(strategy.isMatchingSchool("academiaschool")).toBe(true)
      expect(strategy.isMatchingSchool("notacademiaschool")).toBe(false)
      expect(strategy.isMatchingSchool(null)).toBe(false)
      expect(strategy.isMatchingUrl({ url: "http://example.com" })).toBe(false)
    })
  })

  describe("isMatchingUrl", () => {
    it.each([
      ["a regular expression", [/example/]],
      ["a host", ["example.com"]],
      ["one of several matchers", ["elsewhere.com", /example/]],
    ])("matches the url with %s", (_, match) => {
      const strategy = new SchoolStrategy({ match })

      expect(strategy.isMatchingUrl({ url: "http://example.com" })).toBe(true)
      expect(
        strategy.isMatchingUrl({ url: "http://other.com/?from=example.com" }),
      ).toBe(false)
    })
  })

  describe("transformEvents", () => {
    const strategy = new SchoolStrategy({
      reader: ({ title }) => ({ title: title.replace("MATH101 ", "") }),
    })
    const event = fetcherCalendarEventFactory.build({
      title: "MATH101 Algèbre",
      location: "Salle 1",
    })

    it("leaves the events as written when the rules take too long", () => {
      const strategy = new SchoolStrategy({
        school: "generic",
        reader: ({ title }) => ({
          title: /^(?:a+)+$/.test(title) ? "" : "Algèbre",
        }),
      })
      const events = ["one", `${"a".repeat(60)}!`, "three"].map((title) =>
        fetcherCalendarEventFactory.build({
          title,
          description: "TEST est malade\nL1",
        }),
      )

      const shown = strategy.transformEvents(events)
      expect(shown.map(({ title }) => title)).toEqual([
        "Algèbre",
        events[1].title,
        "three",
      ])
      expect(shown.map(({ description }) => description)).toEqual([
        "L1",
        "L1",
        "L1",
      ])
    })

    it("reads the events of the school and keeps what it wrote", () => {
      expect(strategy.transformEvents([event])).toMatchObject([
        {
          title: "Algèbre",
          source: { title: "MATH101 Algèbre", location: "Salle 1" },
        },
      ])
    })
  })
})
