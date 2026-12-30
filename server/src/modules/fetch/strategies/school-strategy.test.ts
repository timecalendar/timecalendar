import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fetcherCalendarEventFactory } from "modules/fetch/factories/fetcher-calendar-event.factory"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import { defaultPipes } from "modules/fetch/pipes/pipes"
import { hyperplanningReader } from "modules/fetch/readers/hyperplanning"
import { readWith } from "modules/fetch/readers/school-reader"
import { ReplaceUrlRenamer } from "modules/fetch/renamers/replace-url-renamer"
import schoolStrategies from "modules/fetch/schools/schools"
import { ulbReader } from "modules/fetch/schools/ulb/ulb-reader"
import { univgrenobleReader } from "modules/fetch/schools/univgrenoble/univgrenoble-reader"
import { univmontpellier3Reader } from "modules/fetch/schools/univmontpellier3/univmontpellier3-reader"
import { univstrasbourgReader } from "modules/fetch/schools/univstrasbourg/univstrasbourg-reader"
import genericStrategy from "modules/fetch/strategies/generic-strategy"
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

    it("transformEventsAsync matches transformEvents and keeps timeout protection", async () => {
      expect(await strategy.transformEventsAsync([event])).toEqual(
        strategy.transformEvents([event]),
      )

      const slowStrategy = new SchoolStrategy({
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

      const shown = await slowStrategy.transformEventsAsync(events)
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

    it("transformEventsAsync completes cleanly even under fake timers with large batches", async () => {
      jest.useFakeTimers({ now: new Date("2026-09-01T08:00:00Z") })
      try {
        const batch = Array.from({ length: 200 }, (_, i) =>
          fetcherCalendarEventFactory.build({
            uid: `evt-${i}`,
            title: `MATH101 Algèbre ${i}`,
          }),
        )
        const result = await strategy.transformEventsAsync(batch)
        expect(result).toHaveLength(200)
        expect(result[0].title).toBe("Algèbre 0")
      } finally {
        jest.useRealTimers()
      }
    })

    it("memoizes repeated templates within one call while preserving per-occurrence fields and isolation", async () => {
      const reader = jest.fn(({ title }: FetcherCalendarEvent) => ({
        title: title.replace("MATH101 ", ""),
        teachers: ["M. DUPONT Jean"],
      }))
      const memoStrategy = new SchoolStrategy({
        school: "memo-test",
        reader,
      })

      const batch = Array.from({ length: 40 }, (_, i) => {
        const start = new Date(Date.UTC(2026, 8, 1 + i, 8, 0, 0))
        const end = new Date(start.getTime() + 7_200_000)
        return fetcherCalendarEventFactory.build({
          uid: `evt-${i}`,
          title: i % 2 === 0 ? "MATH101 Algèbre" : "MATH101 Analyse",
          location: i % 2 === 0 ? "Salle 1" : "Salle 2",
          start,
          end,
        })
      })

      const first = memoStrategy.transformEvents(batch)
      expect(reader).toHaveBeenCalledTimes(2)
      expect(first.map((e) => e.uid)).toEqual(batch.map((e) => e.uid))
      expect(first[0].start).toEqual(batch[0].start)
      expect(first[2].start).toEqual(batch[2].start)
      expect(first[0].teachers).not.toBe(first[2].teachers)
      expect(first[0].tags).not.toBe(first[2].tags)

      // No cross-call state: a second call invokes the reader again.
      memoStrategy.transformEvents(batch)
      expect(reader).toHaveBeenCalledTimes(4)

      // Async path also memoizes large (>64) batches identically.
      const largeBatch = Array.from({ length: 100 }, (_, i) => {
        const start = new Date(Date.UTC(2026, 8, 1 + i, 8, 0, 0))
        const end = new Date(start.getTime() + 7_200_000)
        return fetcherCalendarEventFactory.build({
          uid: `large-evt-${i}`,
          title: i % 2 === 0 ? "MATH101 Algèbre" : "MATH101 Analyse",
          location: i % 2 === 0 ? "Salle 1" : "Salle 2",
          start,
          end,
        })
      })
      reader.mockClear()
      const asyncResult =
        await memoStrategy.transformEventsWithMetaAsync(largeBatch)
      expect(reader).toHaveBeenCalledTimes(2)
      expect(asyncResult).toEqual(
        memoStrategy.transformEventsWithMeta(largeBatch),
      )
    })

    it("keeps date-sensitive cancellations accurate for Grenoble, Strasbourg, and Montpellier 3", () => {
      const cases = [
        {
          name: "univgrenoble",
          reader: univgrenobleReader,
          description: "M. DUPONT\nCours du 13/10 annulé",
          canceledStart: new Date("2026-10-13T08:00:00.000Z"),
          normalStart: new Date("2026-10-20T08:00:00.000Z"),
        },
        {
          name: "univstrasbourg",
          reader: univstrasbourgReader,
          description: "Annulé le 13/10\nM. DUPONT",
          canceledStart: new Date("2026-10-13T08:00:00.000Z"),
          normalStart: new Date("2026-10-20T08:00:00.000Z"),
        },
        {
          name: "univmontpellier3",
          reader: univmontpellier3Reader,
          description: "Séance du 13/10 de 8h à 10h annulée",
          canceledStart: new Date("2026-10-13T06:00:00.000Z"), // 8h Paris
          normalStart: new Date("2026-10-13T08:00:00.000Z"), // 10h Paris
        },
      ]

      for (const c of cases) {
        const s = new SchoolStrategy({ school: c.name, reader: c.reader })
        const make = (uid: string, start: Date) =>
          fetcherCalendarEventFactory.build({
            uid,
            title: "Histoire médiévale",
            location: "Salle 12",
            description: c.description,
            start,
            end: new Date(start.getTime() + 7_200_000),
          })
        const input = [
          make("u1", c.normalStart),
          make("u2", c.canceledStart),
          make("u3", c.normalStart),
        ]
        const unmemoized = input.map(readWith(c.reader))
        expect(s.transformEvents(input)).toEqual(unmemoized)
        expect(s.transformEvents(input).map((e) => e.fields.canceled)).toEqual([
          undefined,
          true,
          undefined,
        ])
      }
    })

    it("keeps uid-sensitive reading accurate for Hyperplanning and ULB", () => {
      const hpStrategy = new SchoolStrategy({
        school: "hp",
        reader: hyperplanningReader,
      })
      const hpEvents = [
        "Cours-1-Index-Education",
        "COURSANNULE-2-Index-Education",
        "Ferie-3-Index-Education",
        "ordinary-uid-4",
      ].map((uid, i) =>
        fetcherCalendarEventFactory.build({
          uid,
          title: "Anglais - Mme DUPONT Marie",
          description: "Matière : Anglais\nEnseignant : Mme DUPONT Marie",
          start: new Date(Date.UTC(2026, 9, 1 + i, 8, 0, 0)),
          end: new Date(Date.UTC(2026, 9, 1 + i, 10, 0, 0)),
        }),
      )
      expect(hpStrategy.transformEvents(hpEvents)).toEqual(
        hpEvents.map(readWith(hyperplanningReader)),
      )

      const ulbStrategy = new SchoolStrategy({
        school: "ulb",
        reader: ulbReader,
      })
      const ulbEvents = [
        "100-1537855481-0@timeedit.com",
        "101-1729848895-0@timeedit.com",
        "102-1664364252-0@timeedit.com",
        "103-999999-0@timeedit.com",
        "plain-uid",
      ].map((uid, i) =>
        fetcherCalendarEventFactory.build({
          uid,
          title: "CHIMI1051, Travaux pratiques, B1-KINE",
          description: "Chimie générale\nDUPONT Jean",
          start: new Date(Date.UTC(2026, 9, 1 + i, 8, 0, 0)),
          end: new Date(Date.UTC(2026, 9, 1 + i, 10, 0, 0)),
        }),
      )
      expect(ulbStrategy.transformEvents(ulbEvents)).toEqual(
        ulbEvents.map(readWith(ulbReader)),
      )
    })

    it("produces byte-for-byte identical output to unmemoized reading across all school strategies and fixtures", () => {
      const transformWithoutMemo = (
        s: SchoolStrategy,
        events: FetcherCalendarEvent[],
      ) => {
        const pipes = [...defaultPipes, ...s.options.eventPipes]
        const piped = events.map((ev) =>
          pipes.reduce((acc, pipe) => pipe(acc), ev),
        )
        if (!s.options.reader) return piped
        const read = readWith(s.options.reader)
        return piped.map(read)
      }

      // 1. All real school ICS fixtures
      const fixtures = [
        { file: "ade-esiee.ics", host: "planif.esiee.fr" },
        { file: "ade-angers.ics", host: "edt.univ-angers.fr" },
        {
          file: "hyperplanning-le-havre.ics",
          host: "hplanning.univ-lehavre.fr",
        },
        { file: "celcat.ics", host: "example.org" },
        { file: "generic.ics", host: "example.org" },
      ]
      for (const fixture of fixtures) {
        const raw = parseIcal(
          readFileSync(
            join(__dirname, "../school-files", fixture.file),
            "utf-8",
          ),
        )
        const s =
          schoolStrategies.find((candidate) =>
            candidate.isMatchingUrl({ url: `https://${fixture.host}/a.ics` }),
          ) ?? genericStrategy
        expect(s.transformEvents(raw)).toEqual(transformWithoutMemo(s, raw))
      }

      // 2. Every registered school strategy on a multi-variant batch with
      // repeated templates, varying durations, allDay, UIDs, and dated notes.
      const batch: FetcherCalendarEvent[] = [
        fetcherCalendarEventFactory.build({
          uid: "Cours-1-Index-Education",
          title: "MATH101 Algèbre - CM - M. DUPONT",
          location: "Amphi A",
          description:
            "Matière : Algèbre\nType : CM\nEnseignant : M. DUPONT\nCours du 13/10 annulé",
          start: new Date("2026-10-13T08:00:00.000Z"),
          end: new Date("2026-10-13T10:00:00.000Z"),
        }),
        fetcherCalendarEventFactory.build({
          uid: "Cours-2-Index-Education",
          title: "MATH101 Algèbre - CM - M. DUPONT",
          location: "Amphi A",
          description:
            "Matière : Algèbre\nType : CM\nEnseignant : M. DUPONT\nCours du 13/10 annulé",
          start: new Date("2026-10-20T08:00:00.000Z"),
          end: new Date("2026-10-20T10:00:00.000Z"),
        }),
        fetcherCalendarEventFactory.build({
          uid: "COURSANNULE-3-Index-Education",
          title: "MATH101 Algèbre - CM - M. DUPONT",
          location: "Amphi A",
          description:
            "Matière : Algèbre\nType : CM\nEnseignant : M. DUPONT\nCours du 13/10 annulé",
          start: new Date("2026-10-20T08:00:00.000Z"),
          end: new Date("2026-10-20T10:00:00.000Z"),
        }),
        fetcherCalendarEventFactory.build({
          uid: "exam-short-1",
          title: "Examen S3",
          location: "Salle 200",
          description: "L2 INFO\nSéance du 13/10 de 8h à 10h annulée",
          start: new Date("2026-10-13T06:00:00.000Z"),
          end: new Date("2026-10-13T08:00:00.000Z"),
        }),
        fetcherCalendarEventFactory.build({
          uid: "exam-long-2",
          title: "Examen S3",
          location: "Salle 200",
          description: "L2 INFO\nSéance du 13/10 de 8h à 10h annulée",
          start: new Date("2026-10-13T06:00:00.000Z"),
          end: new Date("2026-10-13T18:00:00.000Z"),
        }),
        fetcherCalendarEventFactory.build({
          uid: "100-1537855481-0@timeedit.com",
          title: "CHIMI1051, Travaux pratiques, B1-KINE",
          location: "Labo 3",
          description: "Chimie générale\nDUPONT Jean",
          start: new Date("2026-10-14T08:00:00.000Z"),
          end: new Date("2026-10-14T10:00:00.000Z"),
        }),
        fetcherCalendarEventFactory.build({
          uid: "101-1729848895-0@timeedit.com",
          title: "CHIMI1051, Travaux pratiques, B1-KINE",
          location: "Labo 3",
          description: "Chimie générale\nDUPONT Jean",
          start: new Date("2026-10-21T08:00:00.000Z"),
          end: new Date("2026-10-21T10:00:00.000Z"),
        }),
      ]

      for (const s of [genericStrategy, ...schoolStrategies]) {
        expect(s.transformEvents(batch)).toEqual(transformWithoutMemo(s, batch))
      }
    })
  })
})
