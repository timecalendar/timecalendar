import { addDays, set } from "date-fns"
import { startOfCalendarWeek } from "../helpers/dateHelpers"
import type {
  CalendarEventData,
  CalendarEventTag,
  CalendarEventType,
} from "../types"

// A French computer-science licence timetable for the demo, generated around
// the current date (this week and the next) so it always looks alive.

export const DEMO_CALENDAR_NAME = "L3 Informatique · Démo"
export const DEMO_SCHOOL_NAME = "Université de démonstration"

type DemoCourse = {
  /** 0 = Monday … 6 = Sunday. */
  day: number
  /** "08:30"; omitted for all-day events. */
  from?: string
  to?: string
  title: string
  type: CalendarEventType
  color: string
  location?: string
  teachers?: string[]
  description?: string
  tags?: CalendarEventTag[]
}

const ALGO = "#3B82F6"
const BDD = "#10B981"
const WEB = "#F59E0B"
const MATHS = "#8B5CF6"
const ALGO_B = "#06B6D4"
const LANG = "#EF4444"
const PROJECT = "#84CC16"
const NETWORK = "#0EA5E9"
const MANAGEMENT = "#F97316"
const LAW = "#64748B"
const EVENT = "#E91E63"

const EXAM_TAG: CalendarEventTag = { name: "Examen", color: "#DC2626" }
const GROUP_A: CalendarEventTag = { name: "Groupe A", color: ALGO }
const GROUP_B: CalendarEventTag = { name: "Groupe B", color: ALGO_B }

const SHARED_WEEK: DemoCourse[] = [
  {
    day: 0,
    from: "08:30",
    to: "10:30",
    title: "Algorithmique avancée",
    type: "cm",
    color: ALGO,
    location: "Amphi A",
    teachers: ["Claire Martin"],
    description:
      "Graphes pondérés et plus courts chemins.\nSupport de cours : https://example.org/cours/algorithmique",
  },
  {
    day: 0,
    from: "10:45",
    to: "12:15",
    title: "Bases de données",
    type: "td",
    color: BDD,
    location: "Salle B204",
    teachers: ["Hugo Bernard"],
    description: "Requêtes SQL imbriquées et jointures externes.",
  },
  {
    day: 0,
    from: "14:00",
    to: "17:00",
    title: "Développement web",
    type: "tp",
    color: WEB,
    location: "Labo info 3",
    teachers: ["Inès Moreau"],
    description: "Apportez votre ordinateur portable chargé.",
  },
  {
    day: 1,
    from: "08:00",
    to: "10:00",
    title: "Mathématiques discrètes",
    type: "cm",
    color: MATHS,
    location: "Amphi C",
    teachers: ["Paul Lefèvre"],
  },
  {
    day: 1,
    from: "10:15",
    to: "12:15",
    title: "Algorithmique · TD groupe A",
    type: "td",
    color: ALGO,
    location: "Salle B112",
    teachers: ["Claire Martin"],
    tags: [GROUP_A],
  },
  {
    day: 1,
    from: "10:15",
    to: "12:15",
    title: "Algorithmique · TD groupe B",
    type: "td",
    color: ALGO_B,
    location: "Salle B114",
    teachers: ["Nadia Haddad"],
    tags: [GROUP_B],
  },
  {
    day: 1,
    from: "13:30",
    to: "15:00",
    title: "Anglais scientifique",
    type: "class",
    color: LANG,
    location: "Salle L010",
    teachers: ["Emma Wilson"],
  },
  {
    day: 1,
    from: "15:15",
    to: "16:45",
    title: "Mathématiques discrètes",
    type: "td",
    color: MATHS,
    location: "Salle B210",
    teachers: ["Paul Lefèvre"],
  },
  {
    day: 2,
    from: "09:00",
    to: "12:00",
    title: "Projet tutoré",
    type: "project",
    color: PROJECT,
    location: "Salle projet 2",
    teachers: ["Inès Moreau", "Hugo Bernard"],
    description: "Point d'avancement hebdomadaire avec votre tuteur.",
  },
  {
    day: 3,
    from: "08:30",
    to: "10:30",
    title: "Réseaux et protocoles",
    type: "cm",
    color: NETWORK,
    location: "Amphi B",
    teachers: ["Julien Roux"],
  },
  {
    day: 3,
    from: "14:00",
    to: "15:30",
    title: "Gestion de projet",
    type: "cm",
    color: MANAGEMENT,
    location: "Amphi A",
    teachers: ["Sophie Garnier"],
  },
  {
    day: 3,
    from: "15:45",
    to: "17:15",
    title: "Gestion de projet",
    type: "td",
    color: MANAGEMENT,
    location: "Salle C305",
    teachers: ["Sophie Garnier"],
  },
  {
    day: 4,
    from: "09:00",
    to: "11:00",
    title: "Bases de données",
    type: "tp",
    color: BDD,
    location: "Labo info 1",
    teachers: ["Hugo Bernard"],
  },
  {
    day: 4,
    from: "11:15",
    to: "12:45",
    title: "Droit du numérique",
    type: "cm",
    color: LAW,
    location: "Amphi D",
    teachers: ["Marc Dubois"],
  },
]

const THIS_WEEK: DemoCourse[] = [
  ...SHARED_WEEK,
  {
    day: 2,
    title: "Hackathon Green IT",
    type: "project",
    color: EVENT,
    location: "Fablab, bâtiment E",
    description:
      "24 heures pour prototyper un service numérique sobre. Inscriptions : https://example.org/hackathon",
  },
  {
    day: 3,
    from: "10:45",
    to: "12:45",
    title: "Réseaux et protocoles",
    type: "tp",
    color: NETWORK,
    location: "Labo réseaux",
    teachers: ["Julien Roux"],
  },
  {
    day: 4,
    from: "14:00",
    to: "16:00",
    title: "Algorithmique avancée",
    type: "tp",
    color: ALGO,
    location: "Labo info 2",
    teachers: ["Claire Martin"],
  },
]

const NEXT_WEEK: DemoCourse[] = [
  ...SHARED_WEEK,
  {
    day: 0,
    title: "Colloque IA & société",
    type: "class",
    color: EVENT,
    location: "Grand amphithéâtre",
  },
  {
    day: 3,
    from: "10:45",
    to: "12:45",
    title: "Partiel · Mathématiques discrètes",
    type: "exam",
    color: MATHS,
    location: "Amphi C",
    tags: [EXAM_TAG],
    description:
      "Calculatrice interdite. Une feuille A4 recto-verso autorisée.",
  },
  {
    day: 5,
    from: "09:00",
    to: "12:00",
    title: "Rattrapage TP Réseaux",
    type: "tp",
    color: NETWORK,
    location: "Labo réseaux",
    teachers: ["Julien Roux"],
  },
]

const at = (day: Date, time: string) => {
  const [hours, minutes] = time.split(":").map(Number)
  return set(day, { hours, minutes, seconds: 0, milliseconds: 0 })
}

const toUtcMidnight = (day: Date) =>
  new Date(
    Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()),
  ).toISOString()

function buildWeek(
  courses: readonly DemoCourse[],
  weekStart: Date,
  weekIndex: number,
): CalendarEventData[] {
  return courses.map((course, index) => {
    const day = addDays(weekStart, course.day)
    const allDay = !course.from || !course.to
    return {
      uid: `demo-${weekIndex}-${index}`,
      title: course.title,
      start: allDay ? toUtcMidnight(day) : at(day, course.from!).toISOString(),
      end: allDay
        ? toUtcMidnight(addDays(day, 1))
        : at(day, course.to!).toISOString(),
      allDay,
      type: course.type,
      color: course.color,
      location: course.location ?? null,
      description: course.description ?? null,
      teachers: course.teachers ?? [],
      tags: course.tags ?? [],
      canceled: false,
    }
  })
}

/** The demo timetable of the week holding `now` and of the week after it. */
export function generateDemoEvents(
  now: Date = new Date(),
): CalendarEventData[] {
  const weekStart = startOfCalendarWeek(now)
  return [
    ...buildWeek(THIS_WEEK, weekStart, 0),
    ...buildWeek(NEXT_WEEK, addDays(weekStart, 7), 1),
  ]
}
