import { describe, expect, it } from "vitest"
import { slugifyFilename } from "./download"
import {
  buildIcsCalendar,
  escapeIcsText,
  foldIcsLine,
  formatIcsUtc,
  type IcsEvent,
} from "./ics"

const utf8 = (value: string) => new TextEncoder().encode(value).length

const baseEvent: IcsEvent = {
  uid: "ade-42",
  title: "Algorithmique avancée",
  start: "2026-12-14T08:30:00.000Z",
  end: "2026-12-14T10:00:00.000Z",
  allDay: false,
  type: "cm",
  location: "Amphi A",
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
}

const NOW = new Date("2026-12-11T09:15:30.000Z")

/** The unfolded content lines of a document. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n")

describe("escapeIcsText", () => {
  it("escapes backslashes, semicolons, commas and newlines", () => {
    expect(escapeIcsText("a\\b;c,d\ne")).toBe("a\\\\b\\;c\\,d\\ne")
  })

  it("turns CRLF and CR into a single escaped newline", () => {
    expect(escapeIcsText("one\r\ntwo\rthree")).toBe("one\\ntwo\\nthree")
  })

  it("strips control characters", () => {
    expect(escapeIcsText("ta\u0000b\u0007le\u001F\u007F")).toBe("table")
  })

  it("escapes the backslash before the characters it introduces", () => {
    expect(escapeIcsText("\\;")).toBe("\\\\\\;")
  })
})

describe("foldIcsLine", () => {
  it("leaves lines of 75 octets or fewer untouched", () => {
    const line = `SUMMARY:${"a".repeat(67)}`
    expect(utf8(line)).toBe(75)
    expect(foldIcsLine(line)).toBe(line)
  })

  it("folds long ASCII lines at 75 octets with a leading space", () => {
    const line = `DESCRIPTION:${"x".repeat(200)}`
    const folded = foldIcsLine(line)
    const parts = folded.split("\r\n")
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(utf8(part)).toBeLessThanOrEqual(75)
    expect(utf8(parts[0]!)).toBe(75)
    for (const part of parts.slice(1)) expect(part.startsWith(" ")).toBe(true)
    expect(folded.replace(/\r\n /g, "")).toBe(line)
  })

  it("never splits a multi-byte character (accents and emoji)", () => {
    const line = `SUMMARY:${"é".repeat(50)}${"🎓".repeat(20)}${"à".repeat(33)}`
    const folded = foldIcsLine(line)
    const parts = folded.split("\r\n")
    const decoder = new TextDecoder("utf-8", { fatal: true })
    for (const part of parts) {
      const bytes = new TextEncoder().encode(part)
      expect(bytes.length).toBeLessThanOrEqual(75)
      // Re-decoding each physical line on its own proves no sequence was cut.
      expect(() => decoder.decode(bytes)).not.toThrow()
      expect(part).not.toMatch(/[\uD800-\uDBFF]$/)
    }
    expect(folded.replace(/\r\n /g, "")).toBe(line)
  })

  it("folds right before a character that would cross the limit", () => {
    // 74 ASCII octets, then a 4-octet emoji: it moves to the next line whole.
    const line = `${"a".repeat(74)}🎓b`
    const [first, second] = foldIcsLine(line).split("\r\n")
    expect(first).toBe("a".repeat(74))
    expect(second).toBe(" 🎓b")
  })
})

describe("formatIcsUtc", () => {
  it("writes a UTC date-time", () => {
    expect(formatIcsUtc(new Date("2026-01-05T07:04:09.000Z"))).toBe(
      "20260105T070409Z",
    )
  })
})

describe("buildIcsCalendar", () => {
  it("writes the calendar envelope with CRLF line endings only", () => {
    const ics = buildIcsCalendar([baseEvent], { name: "L3 Info", now: NOW })
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true)
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true)
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/)
    const lines = unfold(ics)
    expect(lines).toContain("VERSION:2.0")
    expect(lines).toContain("PRODID:-//TimeCalendar//Web//FR")
    expect(lines).toContain("CALSCALE:GREGORIAN")
    expect(lines).toContain("METHOD:PUBLISH")
    expect(lines).toContain("X-WR-CALNAME:L3 Info")
  })

  it("omits X-WR-CALNAME without a name", () => {
    const ics = buildIcsCalendar([], { now: NOW })
    expect(ics).not.toContain("X-WR-CALNAME")
    expect(ics).toBe(
      "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//TimeCalendar//Web//FR\r\nCALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\nEND:VCALENDAR\r\n",
    )
  })

  it("writes timed events as UTC instants", () => {
    const lines = unfold(buildIcsCalendar([baseEvent], { now: NOW }))
    expect(lines).toContain("BEGIN:VEVENT")
    expect(lines).toContain("DTSTAMP:20261211T091530Z")
    expect(lines).toContain("DTSTART:20261214T083000Z")
    expect(lines).toContain("DTEND:20261214T100000Z")
    expect(lines).toContain("SUMMARY:Algorithmique avancée")
    expect(lines).toContain("LOCATION:Amphi A")
    expect(lines).toContain("CATEGORIES:CM")
    expect(lines).toContain("END:VEVENT")
    expect(lines.some((line) => line.startsWith("STATUS:"))).toBe(false)
    expect(lines.some((line) => line.startsWith("DESCRIPTION:"))).toBe(false)
  })

  it("writes all-day events as dates with an exclusive end", () => {
    const lines = unfold(
      buildIcsCalendar(
        [
          {
            ...baseEvent,
            allDay: true,
            start: "2026-12-18T00:00:00.000Z",
            end: "2026-12-19T00:00:00.000Z",
          },
        ],
        { now: NOW },
      ),
    )
    expect(lines).toContain("DTSTART;VALUE=DATE:20261218")
    expect(lines).toContain("DTEND;VALUE=DATE:20261219")
  })

  it("gives a one-day all-day event without a later end the next day as end", () => {
    const lines = unfold(
      buildIcsCalendar(
        [
          {
            ...baseEvent,
            allDay: true,
            start: "2026-12-18T00:00:00.000Z",
            end: "2026-12-18T00:00:00.000Z",
          },
        ],
        { now: NOW },
      ),
    )
    expect(lines).toContain("DTSTART;VALUE=DATE:20261218")
    expect(lines).toContain("DTEND;VALUE=DATE:20261219")
  })

  it("marks canceled courses and lists teachers, tags and type", () => {
    const lines = unfold(
      buildIcsCalendar(
        [
          {
            ...baseEvent,
            type: "exam",
            canceled: true,
            description: "Apporter une calculatrice, une règle; un stylo",
            teachers: ["M. Durand", "Mme Leroy"],
            tags: [
              { name: "Groupe 1", color: "#3B82F6" },
              { name: "Rattrapage, session 2", color: "#EF4444" },
            ],
          },
        ],
        { now: NOW },
      ),
    )
    expect(lines).toContain("STATUS:CANCELLED")
    expect(lines).toContain(
      "CATEGORIES:Examen,Groupe 1,Rattrapage\\, session 2",
    )
    expect(lines).toContain(
      "DESCRIPTION:Apporter une calculatrice\\, une règle\\; un stylo\\n\\nEnseignants : M. Durand\\, Mme Leroy",
    )
  })

  it("derives a deterministic UID from the source UID and start", () => {
    const first = buildIcsCalendar([baseEvent], { now: NOW })
    const second = buildIcsCalendar([baseEvent], {
      now: new Date("2027-01-01T00:00:00Z"),
    })
    const uid = (ics: string) =>
      unfold(ics).find((line) => line.startsWith("UID:"))
    expect(uid(first)).toBe("UID:ade-42-20261214T083000Z@timecalendar.app")
    expect(uid(first)).toBe(uid(second))
    const other = buildIcsCalendar(
      [{ ...baseEvent, start: "2026-12-21T08:30:00.000Z" }],
      { now: NOW },
    )
    expect(uid(other)).not.toBe(uid(first))
  })

  it("keeps every physical line within 75 octets for long accented text", () => {
    const ics = buildIcsCalendar(
      [
        {
          ...baseEvent,
          title: `Séminaire « Intelligence artificielle générative » 🎓 ${"é".repeat(80)}`,
          description: "Détails ".repeat(40),
        },
      ],
      { now: NOW },
    )
    for (const line of ics.split("\r\n"))
      expect(utf8(line)).toBeLessThanOrEqual(75)
    expect(unfold(ics)).toContain(
      `SUMMARY:Séminaire « Intelligence artificielle générative » 🎓 ${"é".repeat(80)}`,
    )
  })
})

describe("slugifyFilename", () => {
  it("produces ASCII slugs with the extension", () => {
    expect(slugifyFilename("L3 Informatique")).toBe("l3-informatique.ics")
    expect(slugifyFilename("L3 Informatique · Démo")).toBe(
      "l3-informatique-demo.ics",
    )
    expect(slugifyFilename("  Économie & Gestion — Groupe B  ")).toBe(
      "economie-gestion-groupe-b.ics",
    )
  })

  it("falls back when nothing printable remains", () => {
    expect(slugifyFilename("🎓📅")).toBe("calendrier.ics")
    expect(slugifyFilename("")).toBe("calendrier.ics")
  })

  it("strips path separators and bounds the length", () => {
    const slug = slugifyFilename(`../../${"a".repeat(200)}`)
    expect(slug).not.toContain("/")
    expect(slug.length).toBeLessThanOrEqual(64)
  })
})
