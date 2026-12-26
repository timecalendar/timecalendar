const icalFetcher: {
  fetch: jest.Mock<Promise<FetcherCalendarEvent[]>, []>
} = {
  fetch: jest.fn(() => Promise.resolve([])),
}

jest.mock("modules/fetch/fetchers/ical-fetcher", () => {
  return {
    IcalFetcher: jest
      .fn()
      .mockImplementation(() => ({ fetch: icalFetcher.fetch })),
  }
})

import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import {
  EventType,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import adeExportWindowRenamer from "modules/fetch/renamers/ade-export-window-renamer"
import { ReplaceUrlRenamer } from "modules/fetch/renamers/replace-url-renamer"
import schoolStrategies from "modules/fetch/schools/schools"
import { FetchService } from "modules/fetch/services/fetch.service"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"

describe("FetchService", () => {
  const pipe = jest.fn((event) => event)
  let strategies: SchoolStrategy[]
  let fetchService: FetchService

  const crazyschoolFetcher = jest.fn(() => Promise.resolve([]))

  const initService = (events: FetcherCalendarEvent[]) => {
    icalFetcher.fetch.mockImplementationOnce(() => Promise.resolve(events))
    strategies = [
      new SchoolStrategy({
        school: "rouen",
        urlRenamers: [
          new ReplaceUrlRenamer("https://google.com/", "https://bing.com/"),
          new ReplaceUrlRenamer("&format=1", ""),
        ],
        match: ["univ-rouen.fr"],
        eventPipes: [pipe],
      }),
      new SchoolStrategy({
        school: "crazyschool",
        urlRenamers: [new ReplaceUrlRenamer("&crazy=true", "&crazy=false")],
        fetcher: { fetch: crazyschoolFetcher },
      }),
    ]
    fetchService = new FetchService(strategies)
  }

  describe("fetchEvents", () => {
    describe("pre-fetch source validation", () => {
      const uiUrls = [
        "https://edt.univ-lyon1.fr/",
        "https://edt.univ-lyon1.fr/jsp/standard/index.jsp",
        "https://plannings.ube.fr/",
        "https://plannings.ube.fr/jsp/standard/index.jsp",
        "https://proseconsult.umontpellier.fr/",
        "https://proseconsult.umontpellier.fr/direct",
        "https://proseconsult.umontpellier.fr/direct/",
        "https://planning.univ-rennes.fr/",
        "https://planning.univ-rennes.fr/jsp/standard/index.jsp",
        "https://planning.univ-rennes.fr/direct",
        "https://planning.univ-rennes.fr/direct/",
        "https://edt.univ-tlse3.fr/calendar",
        "https://edt.univ-tlse3.fr/calendar/",
        "https://edt.univ-tlse3.fr/calendar/default.aspx",
      ].map((url) => `${url}?data=opaque#fragment`)

      it.each([
        ...uiUrls,
        "",
        "/calendar",
        "https://",
        "ftp://example.com/a.ics",
        "moodlemobile://https://moodle.example?qrlogin=ABC",
        "https://school.example/?next=moodlemobile://https://moodle.example",
      ])("rejects %j before any fetcher", async (url) => {
        initService([])
        icalFetcher.fetch.mockReset().mockResolvedValue([])
        crazyschoolFetcher.mockClear()

        const error = await fetchService
          .fetchEvents({ url }, "crazyschool")
          .catch((failure) => failure)
        expect(error.status).toBe(400)
        expect(error.getResponse()).toEqual({
          message: "Unsupported calendar URL",
          error: "Bad Request",
          statusCode: 400,
        })
        expect(icalFetcher.fetch).not.toHaveBeenCalled()
        expect(crazyschoolFetcher).not.toHaveBeenCalled()
      })

      it.each([
        "https://edt.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?calType=ical&nbWeeks=4",
        "https://plannings.ube.fr/jsp/custom/modules/plannings/direct_cal.jsp?calType=ical&nbWeeks=4",
        "https://planning.univ-rennes.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?calType=ical&nbWeeks=4",
      ])("normalizes and fetches ADE export %s", async (url) => {
        initService([fetcherCalendarEventFactory.build()])
        jest.useFakeTimers({ now: new Date("2026-08-25T12:00:00.000Z") })
        try {
          await fetchService.fetchEvents({ url }, null)
          expect(icalFetcher.fetch).toHaveBeenCalledWith(
            expect.stringContaining("firstDate=2025-08-25&lastDate=2027-08-25"),
            {},
          )
        } finally {
          jest.useRealTimers()
        }
      })

      it("fetches a non-UI Celcat export on the Toulouse 3 host", async () => {
        initService([fetcherCalendarEventFactory.build()])
        const url = "https://edt.univ-tlse3.fr/calendar/export.ics"
        await expect(
          fetchService.fetchEvents({ url }, null),
        ).resolves.toHaveLength(1)
        expect(icalFetcher.fetch).toHaveBeenCalledWith(url, {})
      })
    })

    it("passes the fetch context with the transformed URL", async () => {
      initService([fetcherCalendarEventFactory.build()])
      const context = {
        signal: new AbortController().signal,
        onAttempt: jest.fn(),
      }

      await fetchService.fetchEvents(
        { url: "https://google.com/calendar?format=1" },
        "rouen",
        undefined,
        context,
      )

      expect(icalFetcher.fetch).toHaveBeenCalledWith(
        "https://bing.com/calendar?format=1",
        context,
      )
    })

    it("should fetch events", async () => {
      initService([
        {
          uid: "EDC903E2-3B29-4E7A-B335-20CF153FEDDB",
          title: "Cours",
          allDay: false,
          start: new Date("2021-08-30T07:00:00.000Z"),
          end: new Date("2021-08-30T08:00:00.000Z"),
          description: "",
          location: "Paris",
          type: EventType.CLASS,
          teachers: [],
          tags: [],
          fields: {},
        },
      ])

      const url = "https://ade.univ-rouen.fr/search?export=json&format=1"
      const school = "rouen"

      const events = await fetchService.fetchEvents({ url }, school)

      expect(icalFetcher.fetch).toHaveBeenCalled()
      expect(pipe).toHaveBeenCalled()
      expect(events.length).toBe(1)
    })

    it("keeps the canceled events, marked", async () => {
      initService([
        fetcherCalendarEventFactory.build({ uid: "1" }),
        fetcherCalendarEventFactory.build({
          uid: "2",
          fields: { canceled: true },
        }),
      ])

      const events = await fetchService.fetchEvents(
        { url: "https://google.com/search" },
        "rouen",
      )

      expect(events.map(({ uid, fields }) => [uid, fields.canceled])).toEqual([
        ["1", undefined],
        ["2", true],
      ])
    })

    describe("choice of the school", () => {
      const parisFetcher = { fetch: jest.fn(() => Promise.resolve([])) }
      const service = new FetchService([
        new SchoolStrategy({
          school: "rouen",
          match: ["univ-rouen.fr"],
          reader: () => ({ title: "Read as Rouen" }),
        }),
        new SchoolStrategy({
          school: "paris",
          match: ["univ-paris.fr"],
          fetcher: parisFetcher,
          reader: () => ({ title: "Read as Paris" }),
        }),
      ])
      const titleOf = async (url: string, school: string | null) => {
        icalFetcher.fetch.mockResolvedValueOnce([
          fetcherCalendarEventFactory.build({ title: "As written" }),
        ])
        const [event] = await service.fetchEvents({ url }, school)
        return event.title
      }

      it("trusts the address more than the school the student chose", async () => {
        const url = "https://ade.univ-rouen.fr/x.ics"

        expect(await titleOf(url, "paris")).toBe("Read as Rouen")
        expect(await titleOf(url, null)).toBe("Read as Rouen")
      })

      it("does not read a personal calendar with the rules of a school", async () => {
        expect(await titleOf("https://calendar.example/x.ics", "paris")).toBe(
          "As written",
        )
        // Its fetcher can hold the time zone of its own server.
        expect(parisFetcher.fetch).not.toHaveBeenCalled()
      })

      it("reads an unknown Hyperplanning server for a student with a school", async () => {
        icalFetcher.fetch.mockResolvedValueOnce([
          fetcherCalendarEventFactory.build({
            uid: "Cours-12-3-GROUPE-Index-Education",
            title: "Anglais - Mme DUPONT Marie",
            description: "Matière : Anglais\nEnseignant : Mme DUPONT Marie",
          }),
        ])

        const [event] = await service.fetchEvents(
          { url: "https://edt.example.org/x.ics" },
          "paris",
        )

        expect(event).toMatchObject({
          title: "Anglais",
          teachers: ["Mme DUPONT Marie"],
        })
      })
    })

    it("should use the correct strategy", async () => {
      initService([fetcherCalendarEventFactory.build()])

      const url = "https://google.com/search?export=json&format=1"
      const school = "crazyschool"

      await fetchService.fetchEvents({ url }, school)

      expect(crazyschoolFetcher).toHaveBeenCalledWith(
        "https://google.com/search?export=json&format=1",
        {},
      )
    })

    describe("rename url", () => {
      it("uses only the generic and school strategy if one exists", async () => {
        initService([fetcherCalendarEventFactory.build()])

        jest.useFakeTimers({
          now: new Date("2026-08-25T12:00:00.000Z"),
        })
        const url =
          "https://google.com/jsp/custom/modules/plannings/anonymous_cal.jsp?calType=ical&crazy=true&nbWeeks=4"
        const school = "rouen"

        const events = await fetchService.fetchEvents({ url }, school)

        expect(events.length).toBe(1)
        expect(icalFetcher.fetch).toHaveBeenCalledWith(
          "https://bing.com/jsp/custom/modules/plannings/anonymous_cal.jsp?calType=ical&crazy=true&firstDate=2025-08-25&lastDate=2027-08-25",
          {},
        )
        jest.useRealTimers()
      })

      it("uses only the school strategy if inheritGenericUrlRenamers is false", async () => {
        strategies = [
          new SchoolStrategy({
            school: "oneschool",
            inheritGenericUrlRenamers: false,
          }),
        ]
        fetchService = new FetchService(strategies)

        const url = "https://google.com/search?export=json&nbWeeks=4"
        const school = "oneschool"

        await fetchService.fetchEvents({ url }, school)

        expect(icalFetcher.fetch).toHaveBeenCalledWith(
          "https://google.com/search?export=json&nbWeeks=4",
          {},
        )
      })

      it("applies only the generic strategy when it is selected explicitly", async () => {
        initService([fetcherCalendarEventFactory.build()])
        const url = "https://google.com/search?crazy=true"

        await fetchService.fetchEvents({ url }, "generic")

        expect(icalFetcher.fetch).toHaveBeenCalledWith(url, {})
      })

      it("uses all strategies if no school is provided", async () => {
        initService([fetcherCalendarEventFactory.build()])

        const url = "https://google.com/search?export=json&crazy=true"
        const school = null

        const events = await fetchService.fetchEvents({ url }, school)

        expect(events.length).toBe(1)
        expect(icalFetcher.fetch).toHaveBeenCalledWith(
          "https://bing.com/search?export=json&crazy=false",
          {},
        )
      })

      it("uses all strategies if no school strategy is found", async () => {
        initService([fetcherCalendarEventFactory.build()])

        const url = "https://google.com/search?export=json&crazy=true"
        const school = "unknown"

        const events = await fetchService.fetchEvents({ url }, school)

        expect(events.length).toBe(1)
        expect(icalFetcher.fetch).toHaveBeenCalledWith(
          "https://bing.com/search?export=json&crazy=false",
          {},
        )
      })
    })
  })

  describe("getMinSyncIntervalMinutes", () => {
    // The real strategy list: this is what proves Lyon 1 is recognised.
    const service = new FetchService(schoolStrategies)
    const lyon1Url =
      "https://adelb.univ-lyon1.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=12345&projectId=6&calType=ical"

    const resolve = (url: string, school: string | null) =>
      service.getMinSyncIntervalMinutes({ url }, school)

    it("returns 60 minutes for a Lyon 1 url", () => {
      expect(resolve(lyon1Url, null)).toBe(60)
    })

    it("returns 60 minutes for the Lyon 1 school code", () => {
      expect(resolve("https://calendar.example.com/ical", "univlyon1")).toBe(60)
    })

    it("returns the default for another calendar", () => {
      expect(resolve("https://calendar.example.com/ical", null)).toBe(30)
    })

    it("returns the default for a url that only resembles a Lyon 1 one", () => {
      expect(
        resolve(lyon1Url.replace("univ-lyon1.fr", "univ-lyon2.fr"), null),
      ).toBe(30)
    })

    // We promised Lyon 1 at most one request per hour: no way to write the
    // address of its server may escape.
    it.each([
      lyon1Url.replace("https:", "webcal:"),
      lyon1Url.replace("https:", "http:"),
      lyon1Url.replace("adelb.univ-lyon1.fr", "ADELB.Univ-Lyon1.FR"),
      lyon1Url.replace("univ-lyon1.fr", "univ-lyon1.fr."),
      lyon1Url.replace("univ-lyon1.fr", "univ-lyon1.fr:443"),
      lyon1Url.replace("adelb.", "user:pass@another."),
      lyon1Url.replace("adelb.", ""),
    ])("returns 60 minutes for %s", (url) => {
      expect(resolve(url, null)).toBe(60)
    })

    it("returns the default for a server that only borrows the name", () => {
      expect(
        resolve(
          lyon1Url.replace("univ-lyon1.fr", "univ-lyon1.fr.example.com"),
          null,
        ),
      ).toBe(30)
    })
  })

  describe("url transformation with the real strategy list", () => {
    const service = new FetchService(schoolStrategies)
    const adeUrl = (host: string, dateWindow = "nbWeeks=4") =>
      `https://adelb.${host}/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=12345&projectId=-1&calType=ical&${dateWindow}`

    const fetchWith = async (
      url: string,
      school: string | null = null,
    ): Promise<string> => {
      icalFetcher.fetch.mockImplementationOnce(() =>
        Promise.resolve([fetcherCalendarEventFactory.build()]),
      )
      await service.fetchEvents({ url }, school)
      const calls = icalFetcher.fetch.mock.calls as unknown as [string][]
      return calls[calls.length - 1][0]
    }

    it("keeps a Lyon 1 url's own projectId", async () => {
      await fetchWith(adeUrl("univ-lyon1.fr"))

      expect(icalFetcher.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("&projectId=-1&"),
        {},
      )
    })

    // Le Mans sends links like this one and has no strategy.
    it.each(["unknown-school.example.com", "univ-st-etienne.fr"])(
      "keeps the project of a link of %s",
      async (host) => {
        expect(await fetchWith(adeUrl(host))).toContain("&projectId=-1&")
      },
    )

    it("gives the Brest links without a project the one their server knows", async () => {
      const url = adeUrl("univ-brest.fr").replace("adelb", "ade")

      expect(await fetchWith(url)).toContain("&projectId=3&")
      expect(await fetchWith(url, "ubo")).toContain("&projectId=3&")
      expect(await fetchWith(url.replace("=-1&", "=%2D%31&"))).toContain(
        "&projectId=3&",
      )
      expect(
        await fetchWith(
          `${url.replace("resources=12345", "note=a?projectId=-1")}#end`,
        ),
      ).toMatch(/\?note=a\?projectId=-1&projectId=3&.*#end$/)
      expect(
        await fetchWith(url.replace(/resources=12345&(projectId=-1)/, "$1")),
      ).toContain("?projectId=3&")
      expect(await fetchWith(url.replace("=-1&", "=7&"))).toContain(
        "&projectId=7&",
      )
    })

    it("keeps the project of a link that only mentions Brest", async () => {
      const url = `${adeUrl("example.com")}&from=ade.univ-brest.fr`

      expect(await fetchWith(url)).toContain("&projectId=-1&")
      expect(await fetchWith(url, "ubo")).toContain("&projectId=-1&")
    })

    it.each([
      ["https://adelb.univ-lyon1.fr/a.ics", "univlyon1"],
      ["https://upplanning.appli.univ-poitiers.fr/a.ics", "univpoitiers"],
      ["https://ade.univ-brest.fr/a.ics", "ubo"],
      ["https://example.com/a.ics", "ubo"],
    ])("gives %s of a Brest student the rules of %s", async (url, school) => {
      icalFetcher.fetch.mockResolvedValueOnce([
        fetcherCalendarEventFactory.build(),
      ])
      const debug: Record<string, unknown> = {}
      await service.fetchEvents({ url }, "ubo", debug)
      expect(debug.strategy).toBe(school)
    })

    it("reads webcal in capitals", async () => {
      expect(await fetchWith("WebCal://plannings.ube.fr/a.ics")).toBe(
        "https://plannings.ube.fr/a.ics",
      )
    })

    it("keeps the comma between two groups of Lorraine", async () => {
      const url =
        "https://planning.univ-lorraine.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=101,102&projectId=5&calType=ical&nbWeeks=4"

      expect(await fetchWith(url)).toContain("?resources=101,102&projectId=5&")
    })

    it.each([
      ["https://planning.univ-rennes1.fr/a.ics", "univrennes1"],
      ["https://planning.univ-rennes.fr/a.ics", "univrennes1"],
      ["https://tempo.univ-rennes2.fr/a.ics", "univrennes2"],
      ["https://plannings.u-bourgogne.fr/a.ics", "univbourgogne"],
      ["https://plannings.ube.fr/a.ics", "univbourgogne"],
      ["https://gestion-edt.ube.fr/a.ics", "univbourgogne"],
      ["WebCal://PLANNINGS.UBE.FR/a.ics", "univbourgogne"],
      // Another school that only mentions the name keeps its rules.
      ["https://adelb.univ-lyon1.fr/a.ics#plannings.ube.fr", "univlyon1"],
      [
        "https://upplanning.appli.univ-poitiers.fr/a.ics?from=gestion-edt.ube.fr",
        "univpoitiers",
      ],
      ["https://adecampus.univ-rouen.fr/a.ics#univ-rennes.fr", "univrouen"],
      ["https://notuniv-rennes.fr/a.ics", null],
    ])("resolves %s to %s", async (url, school) => {
      icalFetcher.fetch.mockResolvedValueOnce([
        fetcherCalendarEventFactory.build(),
      ])
      const debug: Record<string, unknown> = {}
      await service.fetchEvents({ url }, null, debug)
      expect(debug.strategy).toBe(school)
    })

    it.each([null, "univbourgogne"])(
      "opens a webcal link of Bourgogne with the school %s",
      async (school) => {
        const link =
          "://plannings.ube.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?data=00ff,1"

        expect(await fetchWith(`webcal${link}`, school)).toBe(`https${link}`)
      },
    )

    describe("bounded ADE export windows", () => {
      beforeEach(() => {
        jest.useFakeTimers({
          now: new Date("2026-08-25T12:00:00.000Z"),
        })
      })

      afterEach(() => {
        jest.useRealTimers()
      })

      const expectBoundedWindow = (url: string) => {
        const parsedUrl = new URL(url)
        expect(parsedUrl.searchParams.get("firstDate")).toBe("2025-08-25")
        expect(parsedUrl.searchParams.get("lastDate")).toBe("2027-08-25")
        expect(parsedUrl.searchParams.has("nbWeeks")).toBe(false)
      }

      it("normalizes an unmatched ADE url and applies generic only once", async () => {
        const rename = jest.spyOn(adeExportWindowRenamer, "rename")

        const transformedUrl = await fetchWith(
          adeUrl("unknown-school.example.com"),
        )

        expectBoundedWindow(transformedUrl)
        expect(rename).toHaveBeenCalledTimes(1)
      })

      it("normalizes a vCal export through a matched school strategy", async () => {
        const transformedUrl = await fetchWith(
          adeUrl(
            "univ-amu.fr",
            "firstDate=2020-01-01&lastDate=2020-01-02",
          ).replace("calType=ical", "calType=vcal"),
        )

        expectBoundedWindow(transformedUrl)
        expect(new URL(transformedUrl).searchParams.get("calType")).toBe("vcal")
      })

      it("preserves Bourgogne's generic-renamer opt-out for vCal too", async () => {
        const originalUrl =
          "https://plannings.u-bourgogne.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?resources=12345&projectId=1&calType=vcal&nbWeeks=4"

        expect(await fetchWith(originalUrl)).toBe(originalUrl)
      })

      it("preserves Bourgogne's generic-renamer opt-out", async () => {
        const originalUrl = adeUrl(
          "u-bourgogne.fr",
          "firstDate=2020-01-01&lastDate=2020-01-02",
        )

        expect(await fetchWith(originalUrl)).toBe(originalUrl)
      })

      it("leaves Savoie Mont Blanc's half-pair repair authoritative", async () => {
        const transformedUrl = await fetchWith(
          "https://ade6-usmb-ro.grenet.fr/jsp/custom/modules/plannings/direct_cal.jsp?resources=5934&projectId=1&calType=ical&login=iCalExport&password=secret&lastDate=2040-08-14",
        )
        const parsedUrl = new URL(transformedUrl)

        expect(parsedUrl.searchParams.get("firstDate")).toBe("2019-08-26")
        expect(parsedUrl.searchParams.get("lastDate")).toBe("2040-08-14")
      })

      it("repairs the half pair of Grenoble like Savoie's, under its own school", async () => {
        const url =
          "https://ade-uga-ro-vs.grenet.fr/jsp/custom/modules/plannings/direct_cal.jsp?resources=5934&projectId=1&calType=ical&lastDate=2040-08-14"
        const debug: Record<string, unknown> = {}
        icalFetcher.fetch.mockResolvedValueOnce([
          fetcherCalendarEventFactory.build(),
        ])

        await service.fetchEvents({ url }, null, debug)

        expect(debug.strategy).toBe("univgrenoble")
        expect(debug.transformedUrl).toContain(
          "&firstDate=2019-08-26&lastDate=2040-08-14",
        )
      })

      it("normalizes Lyon 1 dates while retaining its exported project", async () => {
        const transformedUrl = await fetchWith(
          adeUrl("univ-lyon1.fr", "firstDate=2020-01-01&lastDate=2020-01-02"),
        )

        expectBoundedWindow(transformedUrl)
        expect(new URL(transformedUrl).searchParams.get("projectId")).toBe("-1")
      })
    })
  })
})
