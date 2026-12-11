import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildIcsCalendar,
  escapeIcsText,
  foldIcsLine,
  formatIcsDate,
  formatIcsUtc,
  icsFileName,
} from "./ics.ts"
import { makeEvent } from "./test-fixtures.ts"

const GENERATED_AT = new Date("2026-12-11T09:30:15Z")
const octets = (line: string) => new TextEncoder().encode(line).length

/** Undoes RFC 5545 folding: CRLF followed by one space. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "")

describe("escapeIcsText", () => {
  it("escapes backslashes, semicolons, commas and newlines", () => {
    assert.equal(
      escapeIcsText("a\\b;c,d\ne\r\nf\rg"),
      "a\\\\b\\;c\\,d\\ne\\nf\\ng",
    )
  })

  it("leaves colons and quotes alone", () => {
    assert.equal(escapeIcsText('Salle "A": 12'), 'Salle "A": 12')
  })
})

describe("formatIcsUtc", () => {
  it("formats in UTC with a Z suffix", () => {
    assert.equal(
      formatIcsUtc(new Date("2026-12-10T08:05:09Z")),
      "20261210T080509Z",
    )
  })

  it("converts offset times to UTC", () => {
    assert.equal(
      formatIcsUtc(new Date("2026-12-10T08:00:00+01:00")),
      "20261210T070000Z",
    )
  })

  it("formats local dates for all-day values", () => {
    assert.equal(formatIcsDate(new Date("2027-01-05T00:00:00")), "20270105")
  })
})

describe("foldIcsLine", () => {
  it("keeps short lines intact", () => {
    assert.equal(foldIcsLine("SUMMARY:Algèbre"), "SUMMARY:Algèbre")
  })

  it("folds long lines at 75 octets with a leading space", () => {
    const line = `DESCRIPTION:${"x".repeat(200)}`
    const physical = foldIcsLine(line).split("\r\n")
    assert.ok(physical.length > 1)
    physical.forEach((part, index) => {
      assert.ok(octets(part) <= 75, `line ${index} is ${octets(part)} octets`)
      if (index > 0) assert.ok(part.startsWith(" "))
    })
    assert.equal(unfold(foldIcsLine(line)), line)
  })

  it("never splits a multi-byte character", () => {
    const line = `SUMMARY:${"é".repeat(80)}🎓${"à".repeat(40)}`
    const folded = foldIcsLine(line)
    for (const part of folded.split("\r\n")) {
      assert.ok(octets(part) <= 75)
      assert.ok(!part.includes("�"))
    }
    assert.equal(unfold(folded), line)
  })
})

describe("escapeIcsText control characters", () => {
  it("strips ASCII controls but keeps tabs and line breaks", () => {
    assert.equal(
      escapeIcsText("a\u0000b\u0007c\u000bd\u001fe\u007ff\tg\nh"),
      "abcdef\tg\\nh",
    )
  })
})

describe("buildIcsCalendar", () => {
  const event = makeEvent(
    "evt-1",
    "2026-12-10T08:00:00+01:00",
    "2026-12-10T10:00:00+01:00",
    {
      title: "Analyse, séries; intégrales",
      location: "Amphi A\\B",
      teachers: ["M. Dupont", "Mme Martin"],
      description: "Apporter la calculatrice\nChapitre 3",
      kind: "td",
    },
  )

  it("wraps events in a CRLF-terminated VCALENDAR", () => {
    const ics = buildIcsCalendar([event], {
      calendarName: "L3 Maths, groupe 2",
      generatedAt: GENERATED_AT,
    })
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:"))
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"))
    assert.ok(!/[^\r]\n/.test(ics), "every newline is part of a CRLF")
    assert.ok(ics.includes("X-WR-CALNAME:L3 Maths\\, groupe 2\r\n"))
  })

  it("writes a timed VEVENT in UTC with escaped text", () => {
    const lines = unfold(
      buildIcsCalendar([event], {
        calendarName: "Cal",
        generatedAt: GENERATED_AT,
      }),
    ).split("\r\n")
    const start = lines.indexOf("BEGIN:VEVENT")
    const end = lines.indexOf("END:VEVENT")
    assert.deepEqual(lines.slice(start, end + 1), [
      "BEGIN:VEVENT",
      "UID:evt-1@timecalendar.app",
      "DTSTAMP:20261211T093015Z",
      "DTSTART:20261210T070000Z",
      "DTEND:20261210T090000Z",
      "SUMMARY:Analyse\\, séries\\; intégrales",
      "LOCATION:Amphi A\\\\B",
      "DESCRIPTION:Enseignants : M. Dupont\\, Mme Martin\\n\\nApporter la calculatr" +
        "ice\\nChapitre 3",
      "CATEGORIES:TD",
      "TRANSP:OPAQUE",
      "END:VEVENT",
    ])
  })

  it("writes all-day events as DATE values with an exclusive end", () => {
    const allDay = makeEvent(
      "holiday",
      "2026-12-24T00:00:00",
      "2026-12-26T00:00:00",
      {
        allDay: true,
      },
    )
    const ics = buildIcsCalendar([allDay], {
      calendarName: "Cal",
      generatedAt: GENERATED_AT,
    })
    assert.ok(ics.includes("DTSTART;VALUE=DATE:20261224\r\n"))
    assert.ok(ics.includes("DTEND;VALUE=DATE:20261226\r\n"))
  })

  it("omits empty optional properties", () => {
    const bare = makeEvent("bare", "2026-12-10T08:00:00", "2026-12-10T09:00:00")
    const ics = buildIcsCalendar([bare], {
      calendarName: "Cal",
      generatedAt: GENERATED_AT,
    })
    assert.ok(!ics.includes("LOCATION:"))
    assert.ok(!ics.includes("DESCRIPTION:"))
  })

  it("keeps every physical line within 75 octets", () => {
    const long = makeEvent(
      "long",
      "2026-12-10T08:00:00",
      "2026-12-10T09:00:00",
      {
        description: "Très long descriptif. ".repeat(30),
      },
    )
    const ics = buildIcsCalendar([long], {
      calendarName: "Cal",
      generatedAt: GENERATED_AT,
    })
    for (const line of ics.split("\r\n")) assert.ok(octets(line) <= 75)
  })
})

describe("icsFileName", () => {
  it("slugifies the calendar name", () => {
    assert.equal(
      icsFileName("L3 Mathématiques — Groupe 2"),
      "l3-mathematiques-groupe-2.ics",
    )
    assert.equal(icsFileName("   "), "emploi-du-temps.ics")
  })
})
