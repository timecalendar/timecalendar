import { readFileSync } from "fs"
import { join } from "path/posix"
import ical from "node-ical"
import { NoCalendarEventsError } from "modules/fetch/models/calendar-fetch-failure"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import { buildMonsterIcalFixture } from "scripts/perf/ical-fixture-generator"

describe("IcalFetcher", () => {
  describe("parseIcal", () => {
    it("should return no events for an empty file", () => {
      const events = parseIcal("")

      expect(events.length).toBe(0)
    })

    it("reads the times without a zone in the default one, and no others", () => {
      const file = [
        "BEGIN:VCALENDAR",
        ...[
          ["winter", "DTSTART:20270115T083000"],
          ["summer", "DTSTART:20270615T083000"],
          ["utc", "DTSTART:20270115T083000Z"],
          ["zone", "DTSTART;TZID=America/New_York:20270115T083000"],
          ["day", "DTSTART;VALUE=DATE:20270115"],
        ].flatMap(([uid, start]) => [
          "BEGIN:VEVENT",
          `UID:${uid}`,
          start,
          "END:VEVENT",
        ]),
        "END:VCALENDAR",
      ].join("\r\n")
      const startsOf = (timeZone?: string) =>
        parseIcal(file, timeZone).map(({ start }) => start.toISOString())

      expect(startsOf()).toEqual([
        "2027-01-15T08:30:00.000Z",
        "2027-06-15T08:30:00.000Z",
        "2027-01-15T08:30:00.000Z",
        "2027-01-15T13:30:00.000Z",
        "2027-01-15T00:00:00.000Z",
      ])
      expect(startsOf("Europe/Paris")).toEqual([
        "2027-01-15T07:30:00.000Z",
        "2027-06-15T06:30:00.000Z",
        "2027-01-15T08:30:00.000Z",
        "2027-01-15T13:30:00.000Z",
        "2027-01-15T00:00:00.000Z",
      ])
    })

    it("throws TypeError for non-string inputs", () => {
      expect(() => parseIcal({} as unknown as string)).toThrow(TypeError)
    })

    it("throws NoCalendarEventsError when a calendar contains no VEVENTs", () => {
      expect(() =>
        parseIcal("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n"),
      ).toThrow(NoCalendarEventsError)
    })

    it("should parse a ICal file", () => {
      const ical = readFileSync(join(__dirname, "ical.ics"), "utf-8")

      const events = parseIcal(ical)

      expect(events).toMatchObject([
        {
          uid: "EDC903E2-3B29-4E7A-B335-20CF153FEDDB",
          title: "Cours",
          allDay: false,
          start: new Date("2021-08-30T07:00:00.000Z"),
          end: new Date("2021-08-30T08:00:00.000Z"),
          description: "",
          location: "Paris",
          teachers: [],
          tags: [],
          fields: {},
        },
      ])
    })

    it("should parse full day events", () => {
      const ical = readFileSync(join(__dirname, "ical-allday.ics"), "utf-8")

      const events = parseIcal(ical)

      expect(events).toMatchObject([
        {
          uid: "4B9C2891-A5E1-4CA9-978F-A4F35EEA8B95",
          title: "All day event",
          allDay: true,
          start: new Date("2021-08-31T00:00:00.000Z"),
          end: new Date("2021-09-01T00:00:00.000Z"),
          description: "",
          location: "",
          teachers: [],
          tags: [],
          fields: {},
        },
      ])
    })

    it("should parse events with no information", () => {
      const ical = readFileSync(
        join(__dirname, "ical-empty-event.ics"),
        "utf-8",
      )

      const events = parseIcal(ical)

      expect(events).toMatchObject([
        {
          uid: "",
          title: "",
          allDay: false,
          start: new Date("2021-08-30T08:00:00.000Z"),
          end: new Date("2021-08-30T09:00:00.000Z"),
          description: "",
          location: "",
          teachers: [],
          tags: [],
          fields: {},
        },
      ])
    })

    it("should read properties carrying ICalendar parameters", () => {
      const ical = readFileSync(
        join(__dirname, "ical-parameterized.ics"),
        "utf-8",
      )

      const events = parseIcal(ical)

      expect(events).toMatchObject([
        {
          uid: "PARAM-EVENT-0001",
          title: "Parameterised Course",
          allDay: false,
          start: new Date("2021-08-30T07:00:00.000Z"),
          end: new Date("2021-08-30T08:00:00.000Z"),
          location: "Main Hall",
        },
      ])
    })

    it("should map a recurring event to a single entry", () => {
      const ical = readFileSync(join(__dirname, "ical-recurring.ics"), "utf-8")

      const events = parseIcal(ical)

      expect(events).toHaveLength(1)
      expect(events).toMatchObject([
        {
          uid: "RECURRING-EVENT-0001",
          title: "Weekly Lecture",
          allDay: false,
          start: new Date("2021-08-30T07:00:00.000Z"),
          end: new Date("2021-08-30T08:00:00.000Z"),
          location: "Room A",
        },
      ])
    })

    it("unfolds folded lines, unescapes RFC 5545 text, and handles quoted parameter colons", () => {
      const ical = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:FOLD-001",
        "DTSTART:20260915T080000Z",
        "DTEND:20260915T093000Z",
        'SUMMARY;ALTREP="https://example.com:8443/course":Algo\\, Structs',
        " & Graphs",
        "LOCATION:Room A\\; Floor 2",
        "DESCRIPTION:Line 1\\nLine 2\\\\path",
        "\t continued",
        "BEGIN:VALARM",
        "UID:ALARM-SHOULD-NOT-OVERWRITE",
        "DESCRIPTION:Alarm text",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n")

      const [ev] = parseIcal(ical)
      expect(ev).toMatchObject({
        uid: "FOLD-001",
        title: "Algo, Structs& Graphs",
        location: "Room A; Floor 2",
        description: "Line 1\nLine 2\\path continued",
        start: new Date("2026-09-15T08:00:00.000Z"),
        end: new Date("2026-09-15T09:30:00.000Z"),
      })
    })

    it("converts Windows TZIDs and DST winter/summer offsets accurately", () => {
      const ical = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:WIN-WINTER",
        "DTSTART;TZID=Romance Standard Time:20260115T090000",
        "DURATION:PT1H30M",
        "SUMMARY:Winter Lecture",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:WIN-SUMMER",
        'DTSTART;TZID="Romance Standard Time":20260715T090000',
        "DTEND;TZID=Europe/Paris:20260715T110000",
        "SUMMARY:Summer Lecture",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:NY-SUMMER",
        "DTSTART;TZID=America/New_York:20260715T090000",
        "DTEND;TZID=America/New_York:20260715T100000",
        "SUMMARY:NY Lecture",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n")

      const events = parseIcal(ical)
      expect(events).toHaveLength(3)
      // January in Paris = UTC+1 -> 09:00 local = 08:00Z
      expect(events[0].start).toEqual(new Date("2026-01-15T08:00:00.000Z"))
      expect(events[0].end).toEqual(new Date("2026-01-15T09:30:00.000Z"))
      // July in Paris = UTC+2 -> 09:00 local = 07:00Z
      expect(events[1].start).toEqual(new Date("2026-07-15T07:00:00.000Z"))
      expect(events[1].end).toEqual(new Date("2026-07-15T09:00:00.000Z"))
      // July in New York = UTC-4 -> 09:00 local = 13:00Z
      expect(events[2].start).toEqual(new Date("2026-07-15T13:00:00.000Z"))
      expect(events[2].end).toEqual(new Date("2026-07-15T14:00:00.000Z"))
    })

    it("matches node-ical parity on non-standard TZIDs, offsets, and DST boundaries", () => {
      const cases = [
        {
          uid: "MOZ-PREFIX",
          tzid: "/mozilla.org/20050126_1/Europe/Paris",
          dt: "20260701T100000",
        },
        {
          uid: "FREEASSOC-PREFIX",
          tzid: "/freeassociation.sourceforge.net/Tzfile/Europe/Paris",
          dt: "20260701T100000",
        },
        {
          uid: "TRAILING-SPACE",
          tzid: "Europe/Paris ",
          dt: "20260701T100000",
        },
        {
          uid: "OFFSET-GMT",
          tzid: "GMT+1",
          dt: "20260701T100000",
        },
        {
          uid: "WINDOWS-CITY-GUESS",
          tzid: "Paris, Madrid",
          dt: "20260701T100000",
        },
        {
          uid: "SPRING-FORWARD-GAP",
          tzid: "Europe/Paris",
          dt: "20260329T023000",
        },
        {
          uid: "FALL-BACK-OVERLAP",
          tzid: "Europe/Paris",
          dt: "20261025T023000",
        },
        {
          uid: "CUSTOM-VTIMEZONE",
          tzid: "Custom/CampusPlus01",
          dt: "20260701T100000",
        },
      ]

      const raw = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VTIMEZONE",
        "TZID:Custom/CampusPlus01",
        "BEGIN:STANDARD",
        "DTSTART:19701025T030000",
        "TZOFFSETFROM:+0200",
        "TZOFFSETTO:+0100",
        "END:STANDARD",
        "BEGIN:DAYLIGHT",
        "DTSTART:19700329T020000",
        "TZOFFSETFROM:+0100",
        "TZOFFSETTO:+0200",
        "END:DAYLIGHT",
        "END:VTIMEZONE",
        ...cases.flatMap((c) => [
          "BEGIN:VEVENT",
          `UID:${c.uid}`,
          `DTSTART;TZID=${c.tzid}:${c.dt}`,
          `DTEND;TZID=${c.tzid}:${c.dt}`,
          `SUMMARY:${c.uid}`,
          "END:VEVENT",
        ]),
        "END:VCALENDAR",
      ].join("\r\n")

      const ours = new Map(parseIcal(raw).map((e) => [e.uid, e]))
      const refParsed = ical.parseICS(raw)
      const ref = new Map(
        Object.values(refParsed)
          .filter((v): v is ical.VEvent => v?.type === "VEVENT")
          .map((v) => [v.uid, v]),
      )

      for (const c of cases) {
        const ourEv = ours.get(c.uid)
        const refEv = ref.get(c.uid)
        expect(ourEv).toBeDefined()
        expect(refEv).toBeDefined()
        expect(ourEv!.start.toISOString()).toBe(refEv!.start.toISOString())
      }
    })

    it("matches node-ical parity on text unescaping, UID cleanup, duplicate-UID merge, and RECURRENCE-ID sequence", () => {
      const raw = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        // 1. Quoted SUMMARY & LOCATION
        "BEGIN:VEVENT",
        "UID:QUOTED-1",
        "DTSTART:20260701T080000Z",
        "DTEND:20260701T090000Z",
        'SUMMARY:"Quoted title"',
        'LOCATION:"Room"',
        "END:VEVENT",
        // 2. Escaped & quoted UIDs
        "BEGIN:VEVENT",
        "UID:abc\\,def",
        "DTSTART:20260701T080000Z",
        "DTEND:20260701T090000Z",
        "SUMMARY:Escaped UID",
        "END:VEVENT",
        "BEGIN:VEVENT",
        'UID:"quoted-uid"',
        "DTSTART:20260701T080000Z",
        "DTEND:20260701T090000Z",
        "SUMMARY:Quoted UID",
        "END:VEVENT",
        // 3. Backslash before \n (matches node-ical sequential replaceAll order)
        "BEGIN:VEVENT",
        "UID:SLASH-N",
        "DTSTART:20260701T080000Z",
        "DTEND:20260701T090000Z",
        "SUMMARY:Slash test",
        "DESCRIPTION:C:\\\\new",
        "END:VEVENT",
        // 4. Duplicate UID where second event omits LOCATION -> merges & preserves R1
        "BEGIN:VEVENT",
        "UID:DUP-MERGE",
        "DTSTART:20260701T080000Z",
        "DTEND:20260701T090000Z",
        "SUMMARY:Initial",
        "LOCATION:R1",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:DUP-MERGE",
        "DTSTART:20260701T090000Z",
        "DTEND:20260701T100000Z",
        "SUMMARY:Updated",
        "END:VEVENT",
        // 5. RECURRENCE-ID override (seq 3) followed by non-RRULE master (seq 1) -> keeps override
        "BEGIN:VEVENT",
        "UID:REC-NO-RRULE",
        "RECURRENCE-ID:20260701T080000Z",
        "SEQUENCE:3",
        "DTSTART:20260701T100000Z",
        "DTEND:20260701T110000Z",
        "SUMMARY:Override Seq 3",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:REC-NO-RRULE",
        "SEQUENCE:1",
        "DTSTART:20260701T080000Z",
        "DTEND:20260701T090000Z",
        "SUMMARY:Non-RRULE Seq 1",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n")

      const ours = new Map(parseIcal(raw).map((e) => [e.uid, e]))
      const refParsed = ical.parseICS(raw)
      const ref = new Map(
        Object.values(refParsed)
          .filter((v): v is ical.VEvent => v?.type === "VEVENT")
          .map((v) => [
            typeof v.uid === "string" ? v.uid : String(v.uid ?? ""),
            v,
          ]),
      )

      const strVal = (v: unknown) =>
        typeof v === "string"
          ? v
          : v && typeof v === "object" && "val" in v
            ? ((v.val as string | undefined) ?? "")
            : ""

      expect(ours.size).toBe(ref.size)
      for (const [uid, refEv] of ref.entries()) {
        const ourEv = ours.get(uid)
        expect(ourEv).toBeDefined()
        expect(ourEv!.title).toBe(strVal(refEv.summary).trim())
        expect(ourEv!.description).toBe(strVal(refEv.description).trim())
        expect(ourEv!.location).toBe(strVal(refEv.location))
        expect(ourEv!.start.toISOString()).toBe(refEv.start.toISOString())
        expect(ourEv!.end.toISOString()).toBe(refEv.end!.toISOString())
      }
    })

    it("handles thousands of distinct invalid TZIDs without throwing or unbounded growth", () => {
      const lines = ["BEGIN:VCALENDAR", "VERSION:2.0"]
      for (let i = 0; i < 3000; i++) {
        lines.push(
          "BEGIN:VEVENT",
          `UID:BAD-TZ-${i}`,
          `DTSTART;TZID=Invalid/Zone_${i}:20260701T080000`,
          `DTEND;TZID=Invalid/Zone_${i}:20260701T090000`,
          "SUMMARY:Test",
          "END:VEVENT",
        )
      }
      lines.push("END:VCALENDAR")
      const events = parseIcal(lines.join("\r\n"))
      expect(events).toHaveLength(3000)
      expect(events[0].start).toEqual(new Date("2026-07-01T08:00:00.000Z"))
    })

    it("keeps master VEVENT over RECURRENCE-ID override regardless of order and honors SEQUENCE", () => {
      const ical = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:REC-ORDER",
        "RECURRENCE-ID:20260908T080000Z",
        "DTSTART:20260908T100000Z",
        "DTEND:20260908T110000Z",
        "SUMMARY:Moved Occurrence",
        "SEQUENCE:2",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:REC-ORDER",
        "DTSTART:20260901T080000Z",
        "DTEND:20260901T090000Z",
        "RRULE:FREQ=WEEKLY;COUNT=5",
        "SUMMARY:Master Series",
        "SEQUENCE:1",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:SEQ-DUP",
        "DTSTART:20260901T080000Z",
        "DTEND:20260901T090000Z",
        "SUMMARY:Newer Sequence",
        "SEQUENCE:3",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:SEQ-DUP",
        "DTSTART:20260901T080000Z",
        "DTEND:20260901T090000Z",
        "SUMMARY:Stale Sequence",
        "SEQUENCE:1",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n")

      const events = parseIcal(ical)
      expect(events).toHaveLength(2)
      expect(events[0].title).toBe("Master Series")
      expect(events[1].title).toBe("Newer Sequence")
    })

    it("parses a 4,000-VEVENT monster feed with RRULEs, EXDATEs, and exceptions", () => {
      const ics = buildMonsterIcalFixture({ calendarIndex: 0, variant: "v1" })
      const events = parseIcal(ics)
      expect(events).toHaveLength(3500)
      expect(events[0].uid).toBe("perf-cal-0-evt-0@perf.invalid")
    })
  })
})
