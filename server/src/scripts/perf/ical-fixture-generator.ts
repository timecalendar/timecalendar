/**
 * Deterministic generator for brutal RFC 5545 iCalendar fixtures.
 *
 * Designed to stress every hot path in TimeCalendar's sync pipeline:
 *  - Large counts of non-repeating VEVENTs across multiple timezones
 *    (UTC, IANA Europe/Paris, IANA America/New_York, Windows Romance Standard Time,
 *    all-day VALUE=DATE, DURATION instead of DTEND)
 *  - Dense recurring VEVENTs with complex RRULEs, multi-value EXDATEs,
 *    and RECURRENCE-ID exception overrides (with higher SEQUENCE)
 *  - Nested VALARM subcomponents (carrying their own UIDs)
 *  - Folded multi-line descriptions with RFC 5545 escapes (\n, \,, \;, \\)
 *    and parameterized properties (LANGUAGE=fr, LANGUAGE=en-GB)
 *  - Versioned feed variants ("v1", "v2", "unstable-uids") to stress
 *    large calendar diffs (thousands of added/removed/changed events)
 *    and bad-iCal UID-churn detection.
 */

export type MonsterIcalVariant = "v1" | "v2" | "unstable-uids"

export type MonsterIcalOptions = {
  /** Seed index differentiating multiple calendars (0..N). */
  calendarIndex?: number
  /** Number of non-repeating VEVENT blocks. Default: 3000. */
  nonRepeatingCount?: number
  /** Number of recurring master VEVENTs (with RRULE + EXDATEs). Default: 500. */
  recurringCount?: number
  /** Number of RECURRENCE-ID exception VEVENTs overriding masters. Default: 500. */
  exceptionCount?: number
  /** Number of distinct course titles (drives subject matching). Default: 200. */
  distinctSubjects?: number
  /** Feed mutation variant for diff benchmarking. Default: "v1". */
  variant?: MonsterIcalVariant
  /** Reference start instant for generated future events. */
  referenceDate?: Date
}

export const DEFAULT_MONSTER_ICAL_OPTIONS: Required<MonsterIcalOptions> = {
  calendarIndex: 0,
  nonRepeatingCount: 3000,
  recurringCount: 500,
  exceptionCount: 500,
  distinctSubjects: 200,
  variant: "v1",
  referenceDate: new Date("2027-01-15T00:00:00.000Z"),
}

const SUBJECT_PREFIXES = [
  "Algorithmique avancee",
  "Analyse numerique",
  "Architecture des systemes",
  "Bases de donnees distribuees",
  "Calcul parallele",
  "Compilation et langages",
  "Cryptographie appliquee",
  "Economie industrielle",
  "Electronique numerique",
  "Genie logiciel",
]

const SESSION_KINDS = ["CM", "TD", "TP", "Projet", "Seminaire"]
const ROOMS = [
  "Amphi A",
  "Amphi B",
  "Batiment C - Salle 204",
  "Batiment D - Labo 12",
  "Salle Informatique 3",
  "Campus Nord - B108",
  "Campus Sud - E310",
  "Salle de Conference 1",
]
const TEACHERS = [
  "Prof. A. Martin",
  "Prof. B. Bernard",
  "Prof. C. Thomas",
  "Prof. D. Robert",
  "Prof. E. Petit",
  "Prof. F. Moreau",
]

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`)

const formatUtcStamp = (ms: number): string => {
  const d = new Date(ms)
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(
      d.getUTCSeconds(),
    )}Z`
  )
}

const formatLocalStamp = (ms: number): string => {
  const d = new Date(ms)
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(
      d.getUTCSeconds(),
    )}`
  )
}

const formatDateOnly = (ms: number): string => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(
    d.getUTCDate(),
  )}`
}

const subjectTitle = (index: number, distinctSubjects: number): string => {
  const bucket = index % distinctSubjects
  const prefix = SUBJECT_PREFIXES[bucket % SUBJECT_PREFIXES.length]
  const kind =
    SESSION_KINDS[
      Math.floor(bucket / SUBJECT_PREFIXES.length) % SESSION_KINDS.length
    ]
  return `${prefix} ${kind} #${bucket + 1}`
}

const VTIMEZONE_HEADER = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//TimeCalendar//PerfFixture//EN",
  "CALSCALE:GREGORIAN",
  "METHOD:PUBLISH",
  "X-WR-CALNAME:Perf Monster Calendar",
  "X-WR-TIMEZONE:Europe/Paris",
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Paris",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "DTSTART:19810329T020000",
  "TZNAME:CEST",
  "TZOFFSETTO:+0200",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "DTSTART:19961027T030000",
  "TZNAME:CET",
  "TZOFFSETTO:+0100",
  "END:STANDARD",
  "END:VTIMEZONE",
  "BEGIN:VTIMEZONE",
  "TZID:America/New_York",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:-0500",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
  "DTSTART:20070311T020000",
  "TZNAME:EDT",
  "TZOFFSETTO:-0400",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:-0400",
  "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
  "DTSTART:20071104T020000",
  "TZNAME:EST",
  "TZOFFSETTO:-0500",
  "END:STANDARD",
  "END:VTIMEZONE",
].join("\r\n")

const RRULE_TEMPLATES = [
  "FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=40",
  "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;COUNT=24",
  "FREQ=DAILY;INTERVAL=3;COUNT=50",
  "FREQ=MONTHLY;BYDAY=1MO;COUNT=12",
  "FREQ=WEEKLY;BYDAY=MO;UNTIL=20280630T235959Z",
]

/**
 * Generates a deterministic monster iCal feed.
 *
 * Variant semantics (for diff stress testing):
 *  - "v1": baseline events (0 .. nonRepeatingCount-1) + recurringCount masters
 *    + exceptionCount RECURRENCE-ID overrides.
 *  - "v2": removes first ~16% of non-repeating events, mutates ~33% (time/room/title),
 *    and appends ~16% brand-new future events — producing ~2,000 atomic diffs
 *    on the default 3,000 non-repeating event feed.
 *  - "unstable-uids": identical content to "v1" except every UID has a new prefix,
 *    exercising bad-iCal UID-churn detection and content-based diff fallback.
 */
export const buildMonsterIcalFixture = (
  input: MonsterIcalOptions = {},
): string => {
  const opts = { ...DEFAULT_MONSTER_ICAL_OPTIONS, ...input }
  const {
    calendarIndex,
    nonRepeatingCount,
    recurringCount,
    exceptionCount,
    distinctSubjects,
    variant,
    referenceDate,
  } = opts

  const baseMs = referenceDate.getTime()
  const lines: string[] = [VTIMEZONE_HEADER]
  const uidPrefix =
    variant === "unstable-uids"
      ? `perf-unstable-${calendarIndex}`
      : `perf-cal-${calendarIndex}`

  const removedCount = variant === "v2" ? Math.floor(nonRepeatingCount / 6) : 0
  const mutatedEnd =
    variant === "v2" ? removedCount + Math.floor(nonRepeatingCount / 3) : 0
  const addedCount = variant === "v2" ? Math.floor(nonRepeatingCount / 6) : 0

  const appendNonRepeating = (
    index: number,
    isMutated: boolean,
    isAdded: boolean,
  ) => {
    const uid = isAdded
      ? `${uidPrefix}-added-${index}@perf.invalid`
      : `${uidPrefix}-evt-${index}@perf.invalid`
    const shiftHours = isMutated ? 2 : 0
    // Spread events across ~250 days starting 5 days after referenceDate (all future)
    const dayOffset = Math.floor(index / 12) + 5 + (isAdded ? 260 : 0)
    const hourOffset = 8 + (index % 10) + shiftHours
    const startMs = baseMs + dayOffset * 86_400_000 + hourOffset * 3_600_000
    const endMs = startMs + 5_400_000 // 1h30

    const title = isMutated
      ? `${subjectTitle(index, distinctSubjects)} (Deplace)`
      : subjectTitle(index, distinctSubjects)
    const room =
      ROOMS[(index + (isMutated ? 3 : 0) + calendarIndex) % ROOMS.length]
    const teacher = TEACHERS[(index + calendarIndex) % TEACHERS.length]

    lines.push("BEGIN:VEVENT")
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${formatUtcStamp(baseMs)}`)
    lines.push(`CREATED:${formatUtcStamp(baseMs - 86_400_000)}`)
    lines.push(`LAST-MODIFIED:${formatUtcStamp(baseMs)}`)
    lines.push(`SEQUENCE:${isMutated ? 2 : 1}`)

    const mode = index % 6
    if (mode === 0) {
      lines.push(`DTSTART;TZID=Europe/Paris:${formatLocalStamp(startMs)}`)
      lines.push(`DTEND;TZID=Europe/Paris:${formatLocalStamp(endMs)}`)
    } else if (mode === 1) {
      lines.push(`DTSTART:${formatUtcStamp(startMs)}`)
      lines.push(`DTEND:${formatUtcStamp(endMs)}`)
    } else if (mode === 2) {
      lines.push(`DTSTART;TZID=America/New_York:${formatLocalStamp(startMs)}`)
      lines.push(`DTEND;TZID=America/New_York:${formatLocalStamp(endMs)}`)
    } else if (mode === 3) {
      lines.push(
        `DTSTART;TZID=Romance Standard Time:${formatLocalStamp(startMs)}`,
      )
      lines.push(`DTEND;TZID=Romance Standard Time:${formatLocalStamp(endMs)}`)
    } else if (mode === 4) {
      lines.push(`DTSTART;TZID=Europe/Paris:${formatLocalStamp(startMs)}`)
      lines.push("DURATION:PT1H30M")
    } else {
      lines.push(`DTSTART;VALUE=DATE:${formatDateOnly(startMs)}`)
      lines.push(`DTEND;VALUE=DATE:${formatDateOnly(startMs + 86_400_000)}`)
    }

    if (index % 5 === 0) {
      lines.push(`SUMMARY;LANGUAGE=fr:${title}`)
      lines.push(`LOCATION;LANGUAGE=fr:${room}`)
    } else {
      lines.push(`SUMMARY:${title}`)
      lines.push(`LOCATION:${room}`)
    }

    // Folded multi-line description with RFC 5545 escapes + Exported footer
    lines.push(
      `DESCRIPTION:Matiere : ${title}\\nGroupe : Promo ${
        calendarIndex + 1
      }\\, Section ${(index % 4) + 1}\\; Salle : ${room}\\n`,
    )
    lines.push(
      ` Enseignant : ${teacher}\\nSupport disponible sur l'intranet\\\\cours\\\\${index}\\n(Exported :15/01/2027 08:00)`,
    )
    lines.push("TRANSP:OPAQUE")
    lines.push("STATUS:CONFIRMED")

    if (index % 2 === 0) {
      lines.push("BEGIN:VALARM")
      lines.push(`UID:alarm-${uid}`)
      lines.push("ACTION:DISPLAY")
      lines.push("TRIGGER:-PT15M")
      lines.push("DESCRIPTION:Reminder")
      lines.push("END:VALARM")
    }

    lines.push("END:VEVENT")
  }

  for (let i = removedCount; i < nonRepeatingCount; i++) {
    appendNonRepeating(i, i < mutatedEnd, false)
  }
  for (let i = 0; i < addedCount; i++) {
    appendNonRepeating(i, false, true)
  }

  // Recurring master VEVENTs with RRULEs + multi-value EXDATEs
  for (let r = 0; r < recurringCount; r++) {
    const uid = `${uidPrefix}-rec-${r}@perf.invalid`
    const startMs =
      baseMs + (10 + (r % 30)) * 86_400_000 + (8 + (r % 9)) * 3_600_000
    const endMs = startMs + 7_200_000 // 2h
    const title = subjectTitle(r + 17, distinctSubjects)
    const room = ROOMS[(r + calendarIndex) % ROOMS.length]
    const rrule = RRULE_TEMPLATES[r % RRULE_TEMPLATES.length]

    const exdate1 = formatLocalStamp(startMs + 7 * 86_400_000)
    const exdate2 = formatLocalStamp(startMs + 14 * 86_400_000)
    const exdate3 = formatLocalStamp(startMs + 28 * 86_400_000)

    lines.push("BEGIN:VEVENT")
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${formatUtcStamp(baseMs)}`)
    lines.push(`DTSTART;TZID=Europe/Paris:${formatLocalStamp(startMs)}`)
    lines.push(`DTEND;TZID=Europe/Paris:${formatLocalStamp(endMs)}`)
    lines.push(`SUMMARY;LANGUAGE=fr:${title}`)
    lines.push(`LOCATION:${room}`)
    lines.push(
      `DESCRIPTION:Cours recurrent ${r}\\nEnseignant : ${
        TEACHERS[r % TEACHERS.length]
      }\\n(Exporté le:15/01/2027 08:00)`,
    )
    lines.push(`RRULE:${rrule}`)
    lines.push(`EXDATE;TZID=Europe/Paris:${exdate1},${exdate2}`)
    lines.push(`EXDATE;TZID=Europe/Paris:${exdate3}`)
    lines.push("SEQUENCE:1")
    lines.push("END:VEVENT")
  }

  // RECURRENCE-ID exception overrides referencing the recurring masters
  for (let e = 0; e < exceptionCount && recurringCount > 0; e++) {
    const masterIdx = e % recurringCount
    const uid = `${uidPrefix}-rec-${masterIdx}@perf.invalid`
    const occurrenceWeek = Math.floor(e / recurringCount) + 3
    const origStartMs =
      baseMs +
      (10 + (masterIdx % 30) + occurrenceWeek * 7) * 86_400_000 +
      (8 + (masterIdx % 9)) * 3_600_000
    const movedStartMs = origStartMs + 3_600_000
    const movedEndMs = movedStartMs + 7_200_000
    const title = `${subjectTitle(
      masterIdx + 17,
      distinctSubjects,
    )} (Exception)`
    const room = ROOMS[(masterIdx + 2 + calendarIndex) % ROOMS.length]

    lines.push("BEGIN:VEVENT")
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${formatUtcStamp(baseMs)}`)
    lines.push(
      `RECURRENCE-ID;TZID=Europe/Paris:${formatLocalStamp(origStartMs)}`,
    )
    lines.push(`DTSTART;TZID=Europe/Paris:${formatLocalStamp(movedStartMs)}`)
    lines.push(`DTEND;TZID=Europe/Paris:${formatLocalStamp(movedEndMs)}`)
    lines.push(`SUMMARY:${title}`)
    lines.push(`LOCATION:${room}`)
    lines.push(`DESCRIPTION:Seance exceptionnelle deplacee en ${room}`)
    lines.push("SEQUENCE:2")
    lines.push("END:VEVENT")
  }

  lines.push("END:VCALENDAR", "")
  return lines.join("\r\n")
}
