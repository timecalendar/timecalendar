import type {
  calendarEvents,
  CalendarOnServer,
  checklistItems,
  DeviceWrite,
} from "@/db"

export type ScreenshotLocale = "fr" | "en"
export type ScreenshotTheme = "light" | "dark"
export type ScreenshotScreen = "home" | "calendar" | "tasks"

export const SCREENSHOT_TIMEZONE = "Europe/Paris"
/**
 * Wednesday, October 14, 2026 at 09:41 Europe/Paris (UTC+2, CEST).
 * Matches the standard iOS 9:41 status bar and places the live-time indicator
 * mid-week inside Wednesday morning's first lecture.
 */
export const SCREENSHOT_NOW_ISO = "2026-10-14T07:41:00.000Z"
const SCREENSHOT_UPDATED_ISO = "2026-10-14T07:38:00.000Z"
const SCREENSHOT_CREATED_ISO = "2026-09-01T08:00:00.000Z"
const CALENDAR_ID = "screenshot-demo-calendar"
const CALENDAR_TOKEN = "screenshot-demo-token"

type CalendarEventInsert = typeof calendarEvents.$inferInsert
type ScreenshotEvent = Pick<
  Extract<DeviceWrite, { do: "create"; kind: "personalEvent" }>,
  "record" | "fields"
>
type ChecklistItemInsert = typeof checklistItems.$inferInsert & {
  order: number
}

export interface ScreenshotDataset {
  calendars: readonly CalendarOnServer[]
  events: readonly CalendarEventInsert[]
  personalEvents: readonly ScreenshotEvent[]
  checklistItems: readonly ChecklistItemInsert[]
}

/**
 * Converts a local Europe/Paris wall time in mid-October 2026 (strictly before
 * the Oct 25 DST transition, so always UTC+2) to a canonical UTC ISO string.
 */
function parisOctIso(day: number, hour: number, minute = 0): string {
  return new Date(Date.UTC(2026, 9, day, hour - 2, minute, 0)).toISOString()
}

const PALETTE = {
  algorithms: "#1565C0",
  databases: "#00838F",
  linearAlgebra: "#2E7D32",
  uxDesign: "#6A1B9A",
  networks: "#BF360C",
  operatingSystems: "#283593",
  softwareProject: "#AD1457",
  basketball: "#00897B",
} as const

interface LocalizedText {
  fr: string
  en: string
}

function pick(text: LocalizedText, locale: ScreenshotLocale): string {
  return text[locale]
}

interface RawEventSpec {
  uid: string
  title: LocalizedText
  color: string
  day: number
  startHour: number
  startMinute?: number
  endHour: number
  endMinute?: number
  location: LocalizedText
  teacher: LocalizedText
  tag: LocalizedText
  description: LocalizedText
  type?: "course" | "exam"
}

const SCHEDULE_SPECS: readonly RawEventSpec[] = [
  // Monday, Oct 12
  {
    uid: "shot-mon-algebra",
    title: { fr: "Algèbre linéaire", en: "Linear Algebra" },
    color: PALETTE.linearAlgebra,
    day: 12,
    startHour: 8,
    startMinute: 0,
    endHour: 10,
    endMinute: 0,
    location: { fr: "Amphi Euler", en: "Euler Hall" },
    teacher: { fr: "Prof. Dubois", en: "Dr. Dubois" },
    tag: { fr: "CM", en: "Lecture" },
    description: {
      fr: "Diagonalisation et espaces propres.",
      en: "Diagonalization and eigenspaces.",
    },
  },
  {
    uid: "shot-mon-networks",
    title: { fr: "Réseaux", en: "Networks" },
    color: PALETTE.networks,
    day: 12,
    startHour: 10,
    startMinute: 30,
    endHour: 12,
    endMinute: 0,
    location: { fr: "Salle A102", en: "Hall A102" },
    teacher: { fr: "Prof. Laurent", en: "Dr. Laurent" },
    tag: { fr: "TD", en: "Tutorial" },
    description: {
      fr: "Routage IP et sous-réseaux CIDR.",
      en: "IP routing and CIDR subnets.",
    },
  },
  {
    uid: "shot-mon-os",
    title: { fr: "Systèmes Linux", en: "Operating Systems" },
    color: PALETTE.operatingSystems,
    day: 12,
    startHour: 13,
    startMinute: 30,
    endHour: 15,
    endMinute: 30,
    location: { fr: "Labo C205", en: "Lab C205" },
    teacher: { fr: "Prof. Simon", en: "Dr. Simon" },
    tag: { fr: "TP", en: "Lab" },
    description: {
      fr: "Processus, tubes et synchronisation.",
      en: "Processes, pipes, and synchronization.",
    },
  },

  // Tuesday, Oct 13
  {
    uid: "shot-tue-databases",
    title: { fr: "Bases de données", en: "Databases" },
    color: PALETTE.databases,
    day: 13,
    startHour: 8,
    startMinute: 30,
    endHour: 10,
    endMinute: 30,
    location: { fr: "Amphi Ada", en: "Ada Hall" },
    teacher: { fr: "Prof. Bernard", en: "Dr. Bernard" },
    tag: { fr: "CM", en: "Lecture" },
    description: {
      fr: "Normalisation, index B-tree et plans d'exécution.",
      en: "Normalization, B-tree indexes, and query plans.",
    },
  },
  {
    uid: "shot-tue-algorithms",
    title: { fr: "Algo & Graphes", en: "Graph Theory" },
    color: PALETTE.algorithms,
    day: 13,
    startHour: 11,
    endHour: 12,
    endMinute: 30,
    location: { fr: "Labo B110", en: "Lab B110" },
    teacher: { fr: "Prof. Martin", en: "Dr. Martin" },
    tag: { fr: "TP", en: "Lab" },
    description: {
      fr: "Implémentation des parcours en largeur et Dijkstra.",
      en: "Implementing BFS and Dijkstra shortest paths.",
    },
  },
  {
    uid: "shot-tue-project",
    title: { fr: "Projet logiciel", en: "Software Project" },
    color: PALETTE.softwareProject,
    day: 13,
    startHour: 14,
    endHour: 16,
    location: { fr: "Studio D4", en: "Studio D4" },
    teacher: { fr: "Prof. Garnier", en: "Dr. Garnier" },
    tag: { fr: "Projet", en: "Project" },
    description: {
      fr: "Revue d'architecture et planification du sprint.",
      en: "Architecture review and sprint planning.",
    },
  },

  // Wednesday, Oct 14 — TODAY (frozen clock: 09:41)
  {
    uid: "shot-wed-algorithms",
    title: { fr: "Algo & Graphes", en: "Graph Theory" },
    color: PALETTE.algorithms,
    day: 14,
    startHour: 8,
    startMinute: 0,
    endHour: 10,
    endMinute: 0,
    location: { fr: "Amphi Turing", en: "Turing Hall" },
    teacher: { fr: "Prof. Martin", en: "Dr. Martin" },
    tag: { fr: "CM", en: "Lecture" },
    description: {
      fr: "Plus courts chemins dans les graphes pondérés.",
      en: "Shortest paths in weighted graphs.",
    },
  },
  {
    uid: "shot-wed-databases",
    title: { fr: "Bases de données", en: "Databases" },
    color: PALETTE.databases,
    day: 14,
    startHour: 10,
    startMinute: 30,
    endHour: 12,
    endMinute: 0,
    location: { fr: "Salle B204", en: "Lab B204" },
    teacher: { fr: "Prof. Bernard", en: "Dr. Bernard" },
    tag: { fr: "TD", en: "Tutorial" },
    description: {
      fr: "Requêtes avancées et transactions SQL.",
      en: "Advanced SQL queries and transactions.",
    },
  },
  {
    uid: "shot-wed-ux",
    title: { fr: "Design UX", en: "UX Design" },
    color: PALETTE.uxDesign,
    day: 14,
    startHour: 13,
    startMinute: 30,
    endHour: 15,
    endMinute: 30,
    location: { fr: "Studio C8", en: "Studio C8" },
    teacher: { fr: "Prof. Moreau", en: "Dr. Moreau" },
    tag: { fr: "Atelier", en: "Workshop" },
    description: {
      fr: "Tests utilisateurs et prototypes mobiles.",
      en: "Usability testing and mobile prototypes.",
    },
  },

  // Thursday, Oct 15
  {
    uid: "shot-thu-os",
    title: { fr: "Systèmes Linux", en: "Operating Systems" },
    color: PALETTE.operatingSystems,
    day: 15,
    startHour: 8,
    startMinute: 0,
    endHour: 10,
    endMinute: 0,
    location: { fr: "Amphi Turing", en: "Turing Hall" },
    teacher: { fr: "Prof. Simon", en: "Dr. Simon" },
    tag: { fr: "CM", en: "Lecture" },
    description: {
      fr: "Mémoire virtuelle et pagination.",
      en: "Virtual memory and paging.",
    },
  },
  {
    uid: "shot-thu-algebra",
    title: { fr: "Algèbre linéaire", en: "Linear Algebra" },
    color: PALETTE.linearAlgebra,
    day: 15,
    startHour: 10,
    startMinute: 30,
    endHour: 12,
    endMinute: 0,
    location: { fr: "Salle A201", en: "Hall A201" },
    teacher: { fr: "Prof. Dubois", en: "Dr. Dubois" },
    tag: { fr: "TD", en: "Tutorial" },
    description: {
      fr: "Exercices de révision avant le partiel.",
      en: "Review exercises ahead of the midterm.",
    },
  },
  {
    uid: "shot-thu-networks",
    title: { fr: "Réseaux", en: "Networks" },
    color: PALETTE.networks,
    day: 15,
    startHour: 13,
    startMinute: 30,
    endHour: 15,
    endMinute: 30,
    location: { fr: "Labo C210", en: "Lab C210" },
    teacher: { fr: "Prof. Laurent", en: "Dr. Laurent" },
    tag: { fr: "TP", en: "Lab" },
    description: {
      fr: "Capture de paquets TCP/IP avec Wireshark.",
      en: "TCP/IP packet capture with Wireshark.",
    },
  },

  // Friday, Oct 16
  {
    uid: "shot-fri-exam-algebra",
    title: { fr: "Partiel d’algèbre linéaire", en: "Linear Algebra Midterm" },
    color: PALETTE.linearAlgebra,
    day: 16,
    startHour: 8,
    startMinute: 30,
    endHour: 10,
    endMinute: 30,
    location: { fr: "Amphi Euler", en: "Euler Hall" },
    teacher: { fr: "Prof. Dubois", en: "Dr. Dubois" },
    tag: { fr: "Examen", en: "Exam" },
    description: {
      fr: "Calculatrice non autorisée. Chapitres 1 à 4.",
      en: "No calculators. Covers chapters 1 through 4.",
    },
    type: "exam",
  },
  {
    uid: "shot-fri-project",
    title: { fr: "Projet logiciel", en: "Software Project" },
    color: PALETTE.softwareProject,
    day: 16,
    startHour: 11,
    endHour: 12,
    endMinute: 30,
    location: { fr: "Studio D4", en: "Studio D4" },
    teacher: { fr: "Prof. Garnier", en: "Dr. Garnier" },
    tag: { fr: "Projet", en: "Project" },
    description: {
      fr: "Démo de fin de sprint devant le jury.",
      en: "End-of-sprint demo with the teaching team.",
    },
  },
  {
    uid: "shot-fri-ux",
    title: { fr: "Design UX", en: "UX Design" },
    color: PALETTE.uxDesign,
    day: 16,
    startHour: 14,
    endHour: 15,
    endMinute: 30,
    location: { fr: "Salle B105", en: "Hall B105" },
    teacher: { fr: "Prof. Moreau", en: "Dr. Moreau" },
    tag: { fr: "TD", en: "Tutorial" },
    description: {
      fr: "Accessibilité et contrastes sur mobile.",
      en: "Mobile accessibility and color contrast.",
    },
  },

  // Next week & upcoming exams (visible in Tasks & Exams countdowns)
  {
    uid: "shot-next-mon-os",
    title: { fr: "Systèmes Linux", en: "Operating Systems" },
    color: PALETTE.operatingSystems,
    day: 19,
    startHour: 9,
    endHour: 11,
    location: { fr: "Amphi Turing", en: "Turing Hall" },
    teacher: { fr: "Prof. Simon", en: "Dr. Simon" },
    tag: { fr: "CM", en: "Lecture" },
    description: {
      fr: "Systèmes de fichiers et journaux.",
      en: "File systems and journaling.",
    },
  },
  {
    uid: "shot-next-tue-exam-db",
    title: { fr: "TP noté de bases de données", en: "Databases Lab Exam" },
    color: PALETTE.databases,
    day: 20,
    startHour: 10,
    endHour: 12,
    location: { fr: "Labo B110", en: "Lab B110" },
    teacher: { fr: "Prof. Bernard", en: "Dr. Bernard" },
    tag: { fr: "Examen", en: "Exam" },
    description: {
      fr: "Épreuve pratique SQL sur poste individuel.",
      en: "Hands-on SQL exam in the computer lab.",
    },
    type: "exam",
  },
  {
    uid: "shot-next-fri-exam-algo",
    title: { fr: "Partiel d’algo et graphes", en: "Graph Theory Midterm" },
    color: PALETTE.algorithms,
    day: 23,
    startHour: 9,
    endHour: 11,
    endMinute: 30,
    location: { fr: "Amphi Turing", en: "Turing Hall" },
    teacher: { fr: "Prof. Martin", en: "Dr. Martin" },
    tag: { fr: "Examen", en: "Exam" },
    description: {
      fr: "Complexité, arbres équilibrés et graphes.",
      en: "Complexity, balanced trees, and graphs.",
    },
    type: "exam",
  },
]

interface RawChecklistSpec {
  uuid: string
  eventUid: string
  content: LocalizedText
  isChecked: boolean
  order: number
}

const CHECKLIST_SPECS: readonly RawChecklistSpec[] = [
  // Today (Wed Oct 14) — 1 checked + 3 open
  {
    uuid: "shot-task-1",
    eventUid: "shot-wed-algorithms",
    content: {
      fr: "Relire le cours sur les graphes",
      en: "Review graph traversal slides",
    },
    isChecked: true,
    order: 1,
  },
  {
    uuid: "shot-task-2",
    eventUid: "shot-wed-algorithms",
    content: {
      fr: "Finir l'exercice sur Dijkstra",
      en: "Finish Dijkstra shortest-path lab",
    },
    isChecked: false,
    order: 2,
  },
  {
    uuid: "shot-task-3",
    eventUid: "shot-wed-databases",
    content: {
      fr: "Rendre le schéma SQL (TP 4)",
      en: "Submit SQL schema (Lab 4)",
    },
    isChecked: false,
    order: 1,
  },
  {
    uuid: "shot-task-4",
    eventUid: "shot-wed-ux",
    content: {
      fr: "Apporter les maquettes Figma",
      en: "Bring Figma wireframes",
    },
    isChecked: false,
    order: 1,
  },

  // This week (Thu–Fri) — 2 open
  {
    uuid: "shot-task-5",
    eventUid: "shot-thu-algebra",
    content: {
      fr: "Réviser les valeurs propres",
      en: "Review eigenvalues problem set",
    },
    isChecked: false,
    order: 1,
  },
  {
    uuid: "shot-task-6",
    eventUid: "shot-fri-project",
    content: {
      fr: "Préparer la démo sprint (5 min)",
      en: "Prepare 5-min sprint demo",
    },
    isChecked: false,
    order: 1,
  },

  // Completed earlier this week (Tue Oct 13)
  {
    uuid: "shot-task-7",
    eventUid: "shot-tue-project",
    content: {
      fr: "Pousser la branche API sur Git",
      en: "Push API branch to Git",
    },
    isChecked: true,
    order: 1,
  },

  // Later (Mon Oct 19) — 1 open
  {
    uuid: "shot-task-8",
    eventUid: "shot-next-mon-os",
    content: {
      fr: "Lire le chapitre mémoire virtuelle",
      en: "Read virtual memory chapter",
    },
    isChecked: false,
    order: 1,
  },
]

const BASKET_UID = "shot-basket"

/**
 * Basketball every Thursday evening until the winter break. The practice of 22 October is
 * moved to Friday 23, half an hour later: a changed date for the captures.
 */
function buildBasketball(locale: ScreenshotLocale): ScreenshotEvent[] {
  const basket = {
    title: pick({ fr: "Basket", en: "Basketball" }, locale),
    color: PALETTE.basketball,
    location: pick({ fr: "Gymnase Jean-Bouin", en: "City Gym" }, locale),
  }
  return [
    {
      record: BASKET_UID,
      fields: {
        ...basket,
        time: { startsAt: parisOctIso(1, 18, 30), endsAt: parisOctIso(1, 20) },
        repeat: {
          from: "2026-10-01",
          shift: 0,
          every: 1,
          unit: "week",
          weekdays: null,
          until: "2026-12-17",
          zone: SCREENSHOT_TIMEZONE,
        },
      },
    },
    {
      record: "shot-basket-friday",
      fields: {
        ...basket,
        time: {
          startsAt: parisOctIso(23, 19),
          endsAt: parisOctIso(23, 20, 30),
        },
        partOf: { event: BASKET_UID, day: "2026-10-22" },
      },
    },
  ]
}

export function buildScreenshotDataset(
  locale: ScreenshotLocale,
): ScreenshotDataset {
  const calendarName =
    locale === "fr" ? "L3 Informatique, groupe A" : "B.Sc. Computer Science"
  const schoolName =
    locale === "fr" ? "Université Paris-Saclay" : "University of Science"

  const calendars: CalendarOnServer[] = [
    {
      id: CALENDAR_ID,
      token: CALENDAR_TOKEN,
      name: calendarName,
      schoolName,
      schoolId: "screenshot-demo-school",
      lastUpdatedAt: SCREENSHOT_UPDATED_ISO,
      createdAt: SCREENSHOT_CREATED_ISO,
    },
  ]

  const events: CalendarEventInsert[] = SCHEDULE_SPECS.map((spec) => ({
    uid: spec.uid,
    title: pick(spec.title, locale),
    color: spec.color,
    groupColor: spec.color,
    startsAt: parisOctIso(spec.day, spec.startHour, spec.startMinute ?? 0),
    endsAt: parisOctIso(spec.day, spec.endHour, spec.endMinute ?? 0),
    exportedAt: SCREENSHOT_UPDATED_ISO,
    location: pick(spec.location, locale),
    description: pick(spec.description, locale),
    allDay: false,
    teachers: JSON.stringify([pick(spec.teacher, locale)]),
    tags: JSON.stringify([{ name: pick(spec.tag, locale) }]),
    fields: null,
    type: spec.type ?? "course",
    userCalendarId: CALENDAR_ID,
  }))

  const checklistRows: ChecklistItemInsert[] = CHECKLIST_SPECS.map((spec) => ({
    uuid: spec.uuid,
    eventUid: spec.eventUid,
    content: pick(spec.content, locale),
    isChecked: spec.isChecked,
    order: spec.order,
    createdAt: SCREENSHOT_UPDATED_ISO,
    updatedAt: SCREENSHOT_UPDATED_ISO,
    deletedAt: null,
  }))

  return {
    calendars,
    events,
    personalEvents: buildBasketball(locale),
    checklistItems: checklistRows,
  }
}
