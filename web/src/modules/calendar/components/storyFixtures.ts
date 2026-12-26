import { intlClock, readRepeat } from "@timecalendar/client-core/events"
import type { EventRepeat, WorkspaceEvent } from "../types"

// Courses for the calendar kit's stories, around a fixed week (14–18 Dec 2026)
// so every story renders the same way whatever the day.

export const STORY_NOW = new Date(2026, 11, 15, 10, 45)

const at = (day: number, hours: number, minutes = 0) =>
  new Date(2026, 11, day, hours, minutes).toISOString()

export const storyEvent = (
  overrides: Partial<WorkspaceEvent> = {},
): WorkspaceEvent => {
  const uid = overrides.uid ?? "algo-cm"
  const start = overrides.start ?? at(15, 8, 30)
  return {
    uid,
    key: `story:${uid}:${start}`,
    title: "Algorithmique avancée",
    start,
    end: at(15, 10, 0),
    allDay: false,
    type: "cm",
    color: "#3B82F6",
    location: "Amphi A",
    description: null,
    teachers: ["M. Durand"],
    tags: [],
    canceled: false,
    calendarId: "story",
    calendarName: "L3 Informatique",
    calendarColor: "#E91E63",
    ...overrides,
  }
}

/** Every Tuesday, until the end of June. */
export const storyRepeat: EventRepeat = {
  rule: readRepeat(
    {
      from: "2026-12-15",
      shift: 0,
      every: 1,
      unit: "week",
      weekdays: null,
      until: "2027-06-29",
      zone: "Europe/Paris",
    },
    intlClock,
  ),
  isOwn: false,
  isChanged: false,
}

export const richEvent = storyEvent({
  uid: "bdd-td",
  title: "Bases de données relationnelles",
  type: "td",
  color: "#10B981",
  start: at(15, 10, 15),
  end: at(15, 12, 15),
  location: "Salle B204 (bâtiment Turing)",
  teachers: ["Mme Leroy", "M. Martin"],
  description:
    "Apporter l’énoncé du TP 3.\nSujet et corrigés : https://example.org/cours/bdd\nQuestions : bdd@example.org",
  tags: [
    { name: "Groupe TD2", color: "#8B5CF6" },
    { name: "Semestre 5", color: "#F59E0B" },
  ],
})

export const weekEvents: WorkspaceEvent[] = [
  storyEvent({ uid: "a1", start: at(14, 8, 30), end: at(14, 10, 0) }),
  storyEvent({
    uid: "b1",
    title: "Bases de données",
    type: "td",
    color: "#10B981",
    start: at(15, 10, 15),
    end: at(15, 12, 15),
  }),
  storyEvent({
    uid: "w1",
    title: "Développement web",
    type: "tp",
    color: "#F59E0B",
    start: at(16, 13, 30),
    end: at(16, 16, 30),
  }),
  storyEvent({
    uid: "e1",
    title: "Examen de mathématiques",
    type: "exam",
    color: "#8B5CF6",
    start: at(18, 9, 0),
    end: at(18, 11, 0),
  }),
  storyEvent({ uid: "a2", start: at(21, 8, 30), end: at(21, 10, 0) }),
  storyEvent({ uid: "a3", start: at(7, 8, 30), end: at(7, 10, 0) }),
  storyEvent({ uid: "a4", start: at(29, 8, 30), end: at(29, 10, 0) }),
]
