import type {
  CalendarEvent,
  DateOnlyCalendarEventV1,
  TimedCalendarEventV1,
} from "@/features/calendar/data"
import i18n from "@/i18n"

import {
  CLASS_REMINDER_ID_PREFIX,
  CLASS_REMINDER_MAX_NOTIFICATIONS,
  type ChecklistItemSummary,
  type PlanClassRemindersInput,
  planClassReminders,
} from "./planner"
import { CLASS_REMINDER_DEFAULTS, type ClassReminderPrefs } from "./types"

const ZONE = "Europe/Paris"
// Monday 14 December 2026, 07:00 in Paris (UTC+1).
const NOW = new Date("2026-12-14T07:00:00+01:00")

const ON: ClassReminderPrefs = { ...CLASS_REMINDER_DEFAULTS, enabled: true }
// Only the trigger under test: isolates one rule per case.
const ONLY: ClassReminderPrefs = {
  ...ON,
  firstClassEnabled: false,
  postGapEnabled: false,
  examsAndChecklistsEnabled: false,
  everyClassEnabled: false,
  eveningBriefingEnabled: false,
}

function timed(
  uid: string,
  title: string | undefined,
  start: string,
  end: string,
  extra: Partial<TimedCalendarEventV1> = {},
): TimedCalendarEventV1 {
  return {
    version: 1,
    identity: { source: "synced", uid },
    id: uid,
    title,
    color: "#E91E63",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    kind: "timed",
    allDay: false,
    startsAt: new Date(`${start}+01:00`),
    endsAt: new Date(`${end}+01:00`),
    ...extra,
  }
}

function allDay(
  uid: string,
  title: string,
  day: string,
  nextDay: string,
): DateOnlyCalendarEventV1 {
  return {
    version: 1,
    identity: { source: "synced", uid },
    id: uid,
    title,
    color: "#E91E63",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    kind: "date-only",
    allDay: true,
    startDay: day,
    endDay: nextDay,
    startsAt: new Date(`${day}T00:00:00Z`),
    endsAt: new Date(`${nextDay}T00:00:00Z`),
  }
}

function plan(
  overrides: Partial<PlanClassRemindersInput> & {
    events: readonly CalendarEvent[]
  },
) {
  return planClassReminders({
    now: NOW,
    hiddenUids: new Set(),
    checklistsByEventUid: new Map(),
    prefs: ON,
    locale: "en",
    zone: ZONE,
    t: i18n.getFixedT("en"),
    ...overrides,
  })
}

const fr = { locale: "fr" as const, t: i18n.getFixedT("fr") }
const at = (local: string) => new Date(`${local}+01:00`).getTime()

describe("planClassReminders", () => {
  describe("opt-in", () => {
    it("plans nothing while the master switch is off (the default)", () => {
      expect(CLASS_REMINDER_DEFAULTS.enabled).toBe(false)
      const result = plan({
        prefs: { ...CLASS_REMINDER_DEFAULTS, everyClassEnabled: true },
        events: [
          timed("a", "TP", "2026-12-14T08:00:00", "2026-12-14T10:00:00"),
        ],
      })
      expect(result).toEqual([])
    })
  })

  describe("first class of the day", () => {
    const events = [
      timed("late", "CM Réseaux", "2026-12-14T10:00:00", "2026-12-14T12:00:00"),
      timed(
        "first",
        "TP Systèmes",
        "2026-12-14T08:00:00",
        "2026-12-14T10:00:00",
        {
          location: "Salle 206, Bât. Nautibus",
        },
      ),
      timed("tue", "TD BDD", "2026-12-15T09:00:00", "2026-12-15T11:00:00"),
    ]

    it("reminds the lead time before the first class of each day, room first", () => {
      const result = plan({
        events,
        prefs: { ...ONLY, firstClassEnabled: true },
        ...fr,
      })
      expect(result.map((r) => [r.kind, r.fireAt.getTime()])).toEqual([
        ["first-class", at("2026-12-14T07:30:00")],
        ["first-class", at("2026-12-15T08:30:00")],
      ])
      expect(result[0]).toMatchObject({
        title: "Dans 30 min · TP Systèmes",
        body: "Salle 206, Bât. Nautibus · 08:00–10:00",
        target: { kind: "event", uid: "first" },
      })
    })

    it.each([
      [15, "In 15 min · TD BDD"],
      [60, "In 1 h · TD BDD"],
      [90, "In 1 h 30 min · TD BDD"],
    ] as const)("honors a %i-minute lead", (lead, title) => {
      const result = plan({
        events: [events[2]!],
        prefs: {
          ...ONLY,
          firstClassEnabled: true,
          firstClassLeadMinutes: lead,
        },
      })
      expect(result).toHaveLength(1)
      expect(result[0]!.title).toBe(title)
      expect(result[0]!.fireAt.getTime()).toBe(
        at("2026-12-15T09:00:00") - lead * 60_000,
      )
    })

    it("skips a reminder whose time already passed", () => {
      const result = plan({
        now: new Date("2026-12-14T07:45:00+01:00"),
        events,
        prefs: { ...ONLY, firstClassEnabled: true },
      })
      // Monday's 08:00 class would fire at 07:30: gone. The 10:00 class is not
      // promoted to "first" — the 08:00 class is still today's first.
      expect(result.map((r) => r.target)).toEqual([
        { kind: "event", uid: "tue" },
      ])
    })
  })

  describe("post-gap", () => {
    const day = [
      timed("a", "CM", "2026-12-14T08:00:00", "2026-12-14T10:00:00"),
      timed("b", "TD", "2026-12-14T10:00:00", "2026-12-14T12:00:00"),
      timed("c", "TD BDD", "2026-12-14T14:00:00", "2026-12-14T16:00:00", {
        location: "Salle 104",
      }),
      timed("d", "TP", "2026-12-14T17:59:00", "2026-12-14T19:00:00"),
    ]

    it("reminds 15 min before a class after a break of 2 h or more only", () => {
      const result = plan({
        events: day,
        prefs: { ...ONLY, postGapEnabled: true },
        ...fr,
      })
      // b is back-to-back (no gap), d follows a 1 h 59 gap: both suppressed.
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        kind: "post-gap",
        title: "Reprise dans 15 min · TD BDD",
        body: "Salle 104 · 14:00–16:00",
        target: { kind: "event", uid: "c" },
      })
      expect(result[0]!.fireAt.getTime()).toBe(at("2026-12-14T13:45:00"))
    })

    it("measures the break from the latest end, not the previous start", () => {
      const result = plan({
        events: [
          timed("long", "Long", "2026-12-14T08:00:00", "2026-12-14T13:00:00"),
          timed("short", "Short", "2026-12-14T09:00:00", "2026-12-14T10:00:00"),
          timed("next", "Next", "2026-12-14T14:00:00", "2026-12-14T15:00:00"),
        ],
        prefs: { ...ONLY, postGapEnabled: true },
      })
      expect(result).toEqual([])
    })

    it("merges with the first-class reminder into one notification", () => {
      const result = plan({
        events: day,
        prefs: { ...ONLY, firstClassEnabled: true, postGapEnabled: true },
      })
      expect(result.map((r) => r.kind)).toEqual(["first-class", "post-gap"])
    })
  })

  describe("exams and checklists", () => {
    it("detects an exam by title and reminds 1 h before", () => {
      const result = plan({
        events: [
          timed(
            "e",
            "Examen final Algorithmique",
            "2026-12-14T10:00:00",
            "2026-12-14T12:00:00",
            {
              location: "Amphi A",
            },
          ),
        ],
        prefs: { ...ONLY, examsAndChecklistsEnabled: true },
        ...fr,
      })
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        kind: "exam",
        title: "Examen dans 1 h · Examen final Algorithmique",
        body: "Amphi A · 10:00–12:00",
      })
      expect(result[0]!.fireAt.getTime()).toBe(at("2026-12-14T09:00:00"))
    })

    it("detects an exam from the server type, and partiel / DS titles", () => {
      const events = [
        timed(
          "typed",
          "Algorithmique",
          "2026-12-14T10:00:00",
          "2026-12-14T11:00:00",
        ),
        timed(
          "partiel",
          "Partiel d'anglais",
          "2026-12-15T10:00:00",
          "2026-12-15T11:00:00",
        ),
        timed("ds", "DS Maths", "2026-12-16T10:00:00", "2026-12-16T11:00:00"),
        timed(
          "plain",
          "Design system",
          "2026-12-17T10:00:00",
          "2026-12-17T11:00:00",
        ),
      ]
      const result = plan({
        events,
        examUids: new Set(["typed"]),
        prefs: { ...ONLY, examsAndChecklistsEnabled: true },
      })
      expect(result.map((r) => r.target)).toEqual([
        { kind: "event", uid: "typed" },
        { kind: "event", uid: "partiel" },
        { kind: "event", uid: "ds" },
      ])
    })

    it("lists the unchecked checklist items in the body, after the room", () => {
      const checklists = new Map<string, ChecklistItemSummary[]>([
        [
          "tp",
          [
            { content: "PC portable", isChecked: false },
            { content: "Blouse", isChecked: true },
            { content: "Clé USB", isChecked: false },
          ],
        ],
      ])
      const result = plan({
        events: [
          timed(
            "tp",
            "TP Systèmes",
            "2026-12-14T10:00:00",
            "2026-12-14T12:00:00",
            {
              location: "Salle 206, Bât. Nautibus",
            },
          ),
        ],
        checklistsByEventUid: checklists,
        prefs: { ...ONLY, examsAndChecklistsEnabled: true },
        ...fr,
      })
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        kind: "checklist",
        title: "Dans 30 min · TP Systèmes",
        body: "Salle 206, Bât. Nautibus · ☑ À prendre : PC portable, Clé USB (2)",
      })
    })

    it("stays quiet for exams and checklists when that trigger is off", () => {
      const result = plan({
        events: [
          timed("e", "Examen", "2026-12-14T10:00:00", "2026-12-14T12:00:00"),
        ],
        checklistsByEventUid: new Map([
          ["e", [{ content: "Stylo", isChecked: false }]],
        ]),
        prefs: ONLY,
      })
      expect(result).toEqual([])
    })

    it("ignores a fully checked checklist", () => {
      const result = plan({
        events: [
          timed("tp", "TP", "2026-12-14T10:00:00", "2026-12-14T12:00:00"),
        ],
        checklistsByEventUid: new Map([
          ["tp", [{ content: "PC", isChecked: true }]],
        ]),
        prefs: { ...ONLY, examsAndChecklistsEnabled: true },
      })
      expect(result).toEqual([])
    })
  })

  describe("every class", () => {
    it("is off by default and reminds 15 min before each class when on", () => {
      expect(CLASS_REMINDER_DEFAULTS.everyClassEnabled).toBe(false)
      const events = [
        timed("a", "A", "2026-12-14T08:00:00", "2026-12-14T09:00:00"),
        timed("b", "B", "2026-12-14T09:00:00", "2026-12-14T10:00:00"),
      ]
      expect(plan({ events, prefs: ONLY })).toEqual([])
      const result = plan({
        events,
        prefs: { ...ONLY, everyClassEnabled: true },
      })
      expect(result.map((r) => r.fireAt.getTime())).toEqual([
        at("2026-12-14T07:45:00"),
        at("2026-12-14T08:45:00"),
      ])
    })
  })

  describe("zero-stale filtering", () => {
    it("excludes hidden and cancelled events, and promotes the next first class", () => {
      const result = plan({
        events: [
          timed(
            "hidden",
            "Hidden",
            "2026-12-14T08:00:00",
            "2026-12-14T09:00:00",
          ),
          timed(
            "cancel",
            "Cancelled",
            "2026-12-14T09:00:00",
            "2026-12-14T10:00:00",
            {
              canceled: true,
            },
          ),
          timed("kept", "Kept", "2026-12-14T10:00:00", "2026-12-14T11:00:00"),
        ],
        hiddenUids: new Set(["hidden"]),
        prefs: { ...ONLY, firstClassEnabled: true, everyClassEnabled: true },
      })
      expect(result.map((r) => r.target)).toEqual([
        { kind: "event", uid: "kept" },
      ])
    })

    it("never hides a personal event through a synced hidden uid", () => {
      const result = plan({
        events: [
          timed("same", "Mine", "2026-12-14T10:00:00", "2026-12-14T11:00:00", {
            identity: { source: "personal", uid: "same" },
          }),
        ],
        hiddenUids: new Set(["same"]),
        prefs: { ...ONLY, firstClassEnabled: true },
      })
      expect(result).toHaveLength(1)
    })

    it("ignores all-day events that are not exams", () => {
      const result = plan({
        events: [allDay("hol", "Vacances", "2026-12-15", "2026-12-16")],
        prefs: { ...ON, silentWhenNoClasses: true },
      })
      expect(result).toEqual([])
    })

    it("plans nothing past the 10-day horizon", () => {
      const result = plan({
        events: [
          timed("far", "Far", "2026-12-25T10:00:00", "2026-12-25T11:00:00"),
        ],
        prefs: { ...ONLY, firstClassEnabled: true },
      })
      expect(result).toEqual([])
    })
  })

  describe("evening briefing", () => {
    const tuesday = [
      timed(
        "1",
        "CM Algorithmique",
        "2026-12-15T08:00:00",
        "2026-12-15T10:00:00",
        {
          location: "Amphi B",
        },
      ),
      timed("2", "TD", "2026-12-15T10:15:00", "2026-12-15T12:00:00"),
      timed("3", "TP", "2026-12-15T13:30:00", "2026-12-15T15:30:00"),
      timed(
        "4",
        "Examen de Réseaux",
        "2026-12-15T15:45:00",
        "2026-12-15T17:30:00",
      ),
    ]
    const briefingOnly = { ...ONLY, eveningBriefingEnabled: true }

    it("summarizes the next day at 20:30 the evening before (FR)", () => {
      const result = plan({ events: tuesday, prefs: briefingOnly, ...fr })
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        kind: "evening-briefing",
        title: "Demain · Début à 08:00 (4 cours)",
        body: "CM Algorithmique · Amphi B · Fin à 17:30",
        target: { kind: "home" },
      })
      expect(result[0]!.fireAt.getTime()).toBe(at("2026-12-14T20:30:00"))
    })

    it("adds the exam and checklist callouts (EN) and honors the time", () => {
      const result = plan({
        events: tuesday,
        checklistsByEventUid: new Map([
          ["3", [{ content: "Blouse", isChecked: false }]],
        ]),
        prefs: {
          ...briefingOnly,
          examsAndChecklistsEnabled: true,
          eveningBriefingHour: 21,
          eveningBriefingMinute: 0,
        },
      }).filter((r) => r.kind === "evening-briefing")
      expect(result).toEqual([
        expect.objectContaining({
          title: "Tomorrow · Starts at 08:00 (4 classes)",
          body: "CM Algorithmique · Amphi B · Ends at 17:30 · ⚠ Exam: Examen de Réseaux · ☑ 1 item to prepare",
          fireAt: new Date(at("2026-12-14T21:00:00")),
        }),
      ])
    })

    it("stays silent on days without classes by default", () => {
      // Saturday and Sunday are empty: no Friday/Saturday-evening buzz.
      const result = plan({
        events: [
          timed("fri", "TP", "2026-12-18T08:00:00", "2026-12-18T10:00:00"),
        ],
        prefs: briefingOnly,
      })
      expect(result.map((r) => r.fireAt.getTime())).toEqual([
        at("2026-12-17T20:30:00"),
      ])
    })

    it("says there is no class tomorrow when silence is off", () => {
      const result = plan({
        now: new Date("2026-12-14T21:00:00+01:00"),
        events: [],
        prefs: { ...briefingOnly, silentWhenNoClasses: false },
        ...fr,
      })
      // Every evening of the window, starting tomorrow (tonight's 20:30 passed).
      expect(result[0]).toMatchObject({
        title: "Demain · Aucun cours",
        body: "Profitez de votre journée libre.",
      })
      expect(result[0]!.fireAt.getTime()).toBe(at("2026-12-15T20:30:00"))
    })

    it("mentions an all-day exam and never posts an empty body", () => {
      const result = plan({
        events: [allDay("x", "Examen blanc", "2026-12-16", "2026-12-17")],
        prefs: { ...briefingOnly, examsAndChecklistsEnabled: true },
        ...fr,
      })
      expect(result).toEqual([
        expect.objectContaining({
          // The title names the exam: no duplicate callout in the body.
          title: "Demain · Examen blanc",
          body: "Toute la journée",
          fireAt: new Date(at("2026-12-15T20:30:00")),
        }),
      ])
    })

    it("gives a lone all-day exam its room, and lists the other exams after it (EN)", () => {
      const result = plan({
        events: [
          {
            ...allDay("x", "Mock exam", "2026-12-16", "2026-12-17"),
            location: "  Gymnase  ",
          },
          allDay("y", "Oral", "2026-12-16", "2026-12-17"),
        ],
        examUids: new Set(["x", "y"]),
        prefs: { ...briefingOnly, examsAndChecklistsEnabled: true },
      })
      expect(result).toEqual([
        expect.objectContaining({
          title: "Tomorrow · Mock exam",
          body: "All day · Gymnase · ⚠ Exam: Oral",
        }),
      ])
    })
    it("describes the last day's evening class after now's wall clock", () => {
      // Monday 21:00: the last briefing (Thursday 24, 20:30) describes
      // Friday 25 — through its end, not only until 21:00.
      const result = plan({
        now: new Date("2026-12-14T21:00:00+01:00"),
        events: [
          timed("late", "TD", "2026-12-25T22:00:00", "2026-12-25T23:00:00"),
        ],
        prefs: briefingOnly,
      })
      expect(result).toEqual([
        expect.objectContaining({
          kind: "evening-briefing",
          title: "Tomorrow · Starts at 22:00 (1 class)",
          fireAt: new Date(at("2026-12-24T20:30:00")),
        }),
      ])
    })

    it("counts checklist items on an all-day exam alongside the classes", () => {
      const result = plan({
        events: [
          timed("1", "TD", "2026-12-15T08:00:00", "2026-12-15T10:00:00"),
          allDay("x", "Examen blanc", "2026-12-15", "2026-12-16"),
        ],
        checklistsByEventUid: new Map([
          ["1", [{ content: "Blouse", isChecked: false }]],
          [
            "x",
            [
              { content: "Calculatrice", isChecked: false },
              { content: "Convocation", isChecked: true },
              { content: "Stylo", isChecked: false },
            ],
          ],
        ]),
        prefs: { ...briefingOnly, examsAndChecklistsEnabled: true },
      }).filter((r) => r.kind === "evening-briefing")
      expect(result).toEqual([
        expect.objectContaining({
          body: "TD · Ends at 10:00 · ⚠ Exam: Examen blanc · ☑ 3 items to prepare",
        }),
      ])
    })
  })

  describe("limits and determinism", () => {
    function busyWeeks(): TimedCalendarEventV1[] {
      const events: TimedCalendarEventV1[] = []
      for (let day = 14; day <= 24; day += 1) {
        for (const hour of [8, 10, 13, 15, 17]) {
          const hh = String(hour).padStart(2, "0")
          const end = String(hour + 1).padStart(2, "0")
          events.push(
            timed(
              `ev-${day}-${hour}`,
              `Class ${day}/${hour}`,
              `2026-12-${day}T${hh}:00:00`,
              `2026-12-${day}T${end}:30:00`,
            ),
          )
        }
      }
      return events
    }

    it("caps the plan at 48 notifications, keeping the soonest, sorted", () => {
      const result = plan({
        events: busyWeeks(),
        prefs: { ...ON, everyClassEnabled: true },
      })
      expect(result).toHaveLength(CLASS_REMINDER_MAX_NOTIFICATIONS)
      const times = result.map((r) => r.fireAt.getTime())
      expect(times).toEqual([...times].sort((a, b) => a - b))
      expect(result[0]!.fireAt.getTime()).toBe(at("2026-12-14T07:30:00"))
    })

    it("stays within 48 notifications for a 500-event semester, fast", () => {
      // Five months of a dense timetable, with overlaps, exams and checklists:
      // everything that can trigger is switched on.
      const events: CalendarEvent[] = []
      const checklists = new Map<string, ChecklistItemSummary[]>()
      const examUids = new Set<string>()
      for (let index = 0; index < 500; index += 1) {
        const day = new Date(Date.UTC(2026, 11, 14 + Math.floor(index / 5)))
        const ymd = day.toISOString().slice(0, 10)
        const hour = 8 + (index % 5) * 2
        const hh = String(hour).padStart(2, "0")
        const uid = `sem-${index}`
        events.push(
          timed(
            uid,
            `UE ${index % 17}`,
            `${ymd}T${hh}:00:00`,
            `${ymd}T${hh}:45:00`,
          ),
        )
        if (index % 7 === 0) examUids.add(uid)
        if (index % 3 === 0)
          checklists.set(uid, [{ content: "Calculatrice", isChecked: false }])
      }
      const started = performance.now()
      const result = plan({
        events,
        examUids,
        checklistsByEventUid: checklists,
        prefs: { ...ON, everyClassEnabled: true, silentWhenNoClasses: false },
      })
      const elapsed = performance.now() - started

      expect(result).toHaveLength(CLASS_REMINDER_MAX_NOTIFICATIONS)
      expect(new Set(result.map((r) => r.id)).size).toBe(result.length)
      for (const reminder of result) {
        expect(reminder.fireAt.getTime()).toBeGreaterThan(NOW.getTime())
        expect(reminder.fireAt.getTime()).toBeLessThanOrEqual(
          NOW.getTime() + 10 * 24 * 3_600_000,
        )
      }
      // Generous for a slow CI runner; a quadratic regression blows past it.
      expect(elapsed).toBeLessThan(500)
    })

    it("is deterministic and namespaces every id", () => {
      const input = {
        events: busyWeeks(),
        prefs: { ...ON, everyClassEnabled: true },
      }
      const first = plan(input)
      const second = plan({ ...input, events: [...input.events].reverse() })
      expect(second).toEqual(first)
      for (const reminder of first) {
        expect(reminder.id.startsWith(CLASS_REMINDER_ID_PREFIX)).toBe(true)
      }
      expect(new Set(first.map((r) => r.id)).size).toBe(first.length)
    })

    it("changes the id when the content changes (a moved room)", () => {
      const base = timed(
        "r",
        "TD",
        "2026-12-14T10:00:00",
        "2026-12-14T11:00:00",
        {
          location: "Salle 1",
        },
      )
      const prefs = { ...ONLY, firstClassEnabled: true }
      const before = plan({ events: [base], prefs })
      const after = plan({ events: [{ ...base, location: "Salle 2" }], prefs })
      expect(before[0]!.id).not.toBe(after[0]!.id)
    })

    it("uses a localized fallback for an untitled class", () => {
      const result = plan({
        events: [
          timed("u", undefined, "2026-12-14T10:00:00", "2026-12-14T11:00:00"),
        ],
        prefs: { ...ONLY, firstClassEnabled: true },
      })
      expect(result[0]!.title).toBe("In 30 min · Class")
    })
  })

  describe("time zones", () => {
    const instant = (iso: string) => new Date(iso).getTime()
    const at2 = (uid: string, start: string, end: string) =>
      timed(uid, `Class ${uid}`, "2000-01-01T00:00:00", "2000-01-01T01:00:00", {
        startsAt: new Date(start),
        endsAt: new Date(end),
      })
    const prefs = {
      ...ONLY,
      eveningBriefingEnabled: true,
      firstClassEnabled: true,
    }

    it("keeps 20:30 wall-clock across the spring-forward night (Paris)", () => {
      // Clocks jump 02:00 → 03:00 on Sunday 28 March 2027.
      const result = plan({
        now: new Date("2027-03-27T10:00:00+01:00"),
        events: [
          at2("sun", "2027-03-28T10:00:00+02:00", "2027-03-28T12:00:00+02:00"),
          at2("mon", "2027-03-29T08:00:00+02:00", "2027-03-29T10:00:00+02:00"),
        ],
        prefs,
      })
      const briefings = result.filter((r) => r.kind === "evening-briefing")
      expect(briefings.map((r) => r.fireAt.getTime())).toEqual([
        instant("2027-03-27T19:30:00Z"), // 20:30 CET
        instant("2027-03-28T18:30:00Z"), // 20:30 CEST
      ])
      expect(briefings.map((r) => r.title)).toEqual([
        "Tomorrow · Starts at 10:00 (1 class)",
        "Tomorrow · Starts at 08:00 (1 class)",
      ])
      expect(
        result.find((r) => r.kind === "first-class" && r.id.includes(":mon:"))
          ?.fireAt,
      ).toEqual(new Date("2027-03-29T05:30:00Z"))
    })

    it("keeps 20:30 wall-clock across the fall-back night (Paris)", () => {
      // Clocks fall back 03:00 → 02:00 on Sunday 31 October 2027.
      const result = plan({
        now: new Date("2027-10-30T10:00:00+02:00"),
        events: [
          at2("sun", "2027-10-31T10:00:00+01:00", "2027-10-31T12:00:00+01:00"),
          at2("mon", "2027-11-01T08:00:00+01:00", "2027-11-01T10:00:00+01:00"),
        ],
        prefs,
      })
      expect(
        result
          .filter((r) => r.kind === "evening-briefing")
          .map((r) => r.fireAt.getTime()),
      ).toEqual([
        instant("2027-10-30T18:30:00Z"), // 20:30 CEST
        instant("2027-10-31T19:30:00Z"), // 20:30 CET
      ])
    })

    it("keeps two classes that both read 02:15 in the repeated hour apart (Paris, 31 Oct 2027)", () => {
      const result = plan({
        now: new Date("2027-10-30T22:00:00Z"),
        events: [
          at2(
            "second",
            "2027-10-31T02:15:00+01:00",
            "2027-10-31T02:45:00+01:00",
          ),
          at2(
            "first",
            "2027-10-31T02:15:00+02:00",
            "2027-10-31T02:45:00+02:00",
          ),
        ],
        prefs: { ...ONLY, everyClassEnabled: true },
      })
      expect(
        result.map((r) => [r.target, r.fireAt.toISOString(), r.body]),
      ).toEqual([
        [
          { kind: "event", uid: "first" },
          "2027-10-31T00:00:00.000Z",
          "02:15–02:45",
        ],
        [
          { kind: "event", uid: "second" },
          "2027-10-31T01:00:00.000Z",
          "02:15–02:45",
        ],
      ])
      expect(result[0]!.id).not.toBe(result[1]!.id)
    })

    it("measures a break across the repeated hour in real time, not wall clock", () => {
      const result = plan({
        now: new Date("2027-10-30T22:00:00Z"),
        events: [
          at2(
            "early",
            "2027-10-31T00:30:00+02:00",
            "2027-10-31T01:30:00+02:00",
          ),
          // 01:30 CEST → 03:15 CET: 105 wall-clock minutes, 165 real ones.
          at2("late", "2027-10-31T03:15:00+01:00", "2027-10-31T04:00:00+01:00"),
        ],
        prefs: { ...ONLY, postGapEnabled: true },
      })
      expect(result.map((r) => [r.kind, r.fireAt.toISOString()])).toEqual([
        ["post-gap", "2027-10-31T02:00:00.000Z"],
      ])
    })

    it("files a class that runs past midnight under the day it starts", () => {
      const result = plan({
        events: [
          at2(
            "night",
            "2026-12-14T23:00:00+01:00",
            "2026-12-15T01:00:00+01:00",
          ),
          at2(
            "morning",
            "2026-12-15T08:00:00+01:00",
            "2026-12-15T10:00:00+01:00",
          ),
        ],
        prefs: {
          ...ONLY,
          firstClassEnabled: true,
          postGapEnabled: true,
          eveningBriefingEnabled: true,
        },
      })
      expect(result.map((r) => [r.kind, r.target])).toEqual([
        // Monday 20:30 briefing for Tuesday, then Monday night's class.
        ["evening-briefing", { kind: "home" }],
        ["first-class", { kind: "event", uid: "night" }],
        // Tuesday's first class: the night class neither steals the slot nor
        // turns it into a post-gap class.
        ["first-class", { kind: "event", uid: "morning" }],
      ])
      // Tuesday's briefing counts only Tuesday's class.
      expect(result[0]!.title).toBe("Tomorrow · Starts at 08:00 (1 class)")
    })

    it("plans in the display zone, not the device zone", () => {
      // A Paris student whose display zone is New York: days, briefing time
      // and printed times all follow the display zone whatever the device is.
      const result = plan({
        now: new Date("2026-12-14T12:00:00-05:00"),
        zone: "America/New_York",
        events: [
          at2("ny", "2026-12-15T09:00:00-05:00", "2026-12-15T10:00:00-05:00"),
        ],
        prefs,
      })
      const briefing = result.find((r) => r.kind === "evening-briefing")
      expect(briefing?.fireAt).toEqual(new Date("2026-12-15T01:30:00Z"))
      expect(briefing?.title).toBe("Tomorrow · Starts at 09:00 (1 class)")
      expect(result.find((r) => r.kind === "first-class")?.body).toBe(
        "09:00–10:00",
      )
    })
  })
})
