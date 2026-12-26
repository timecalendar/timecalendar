import { readdirSync, readFileSync } from "node:fs"
import { createServer } from "node:http"

const PORT = Number(process.env.PORT || 4199)

function mondayOfCurrentWeek(): Date {
  const date = new Date()
  const day = date.getDay()
  const diff = (day === 0 ? -6 : 1) - day
  date.setDate(date.getDate() + diff)
  date.setHours(0, 0, 0, 0)
  return date
}

const monday = mondayOfCurrentWeek()
const at = (dayOffset: number, hour: number, minute = 0): string => {
  const date = new Date(monday)
  date.setDate(date.getDate() + dayOffset)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

export const SHARED_TOKEN = "shared-e2e-token-2026"
const DEFAULT_ICAL_URL = "https://ent.example.com/l3-info.ics"
const INITIAL_CALENDAR_NAME = "L3 Informatique · Lyon 1"

const calendarNames = new Map<string, string>([
  [SHARED_TOKEN, INITIAL_CALENDAR_NAME],
])
const tokensByUrl = new Map<string, string>([[DEFAULT_ICAL_URL, SHARED_TOKEN]])
/** What the school changed since, by the url of the calendar and its classes. */
type Change = "gone" | "moved"
const changesByUrl = new Map<string, Record<string, Change>>()

type Recording = {
  shown: {
    calendars: { token: string; name: string }[]
    eventCache: Record<
      string,
      { events: ({ start: string; end: string } & Record<string, unknown>)[] }
    >
  }
}
const RECORDINGS = new URL(
  "../src/modules/calendar/store/fixtures/v1/",
  import.meta.url,
)
/**
 * The calendars of the recordings are still on the server, with the classes that
 * the student saved, except the one that it forgot there. Every other unknown
 * one is gone.
 */
const recorded = new Map(
  readdirSync(RECORDINGS)
    .map(
      (file) =>
        JSON.parse(
          readFileSync(new URL(file, RECORDINGS), "utf8"),
        ) as Recording,
    )
    .flatMap(({ shown }) =>
      shown.calendars.map(({ token, name }) => ({
        calendar: {
          id: `cal-${token}`,
          token,
          name,
          schoolId: null,
          schoolName: null,
          lastUpdatedAt: null,
        },
        events: (shown.eventCache[token]?.events ?? []).map(
          ({ start, end, canceled, ...event }) => ({
            ...event,
            startsAt: start,
            endsAt: end,
            fields: { canceled },
          }),
        ),
      })),
    )
    .filter(({ calendar }) => calendar.token !== "tok_server_forgot")
    .map((answer) => [answer.calendar.token, answer] as const),
)
const requestedSyncTokens = new Set<string>()
let nextUrlTokenId = 1

function resolveOrCreateTokenForUrl(
  url: string,
  requestedName?: string,
): string {
  const existing = tokensByUrl.get(url)
  if (existing) return existing
  const token = `ical-e2e-${nextUrlTokenId++}-token`
  tokensByUrl.set(url, token)
  const name = requestedName?.trim() || INITIAL_CALENDAR_NAME
  calendarNames.set(token, name)
  return token
}

function resolveCalendarName(token: string): string | null {
  return calendarNames.get(token) ?? null
}

const schools = [
  {
    id: "school-lyon1",
    name: "Université Claude Bernard Lyon 1",
    code: "lyon1",
    seoUrl: "/universites/lyon-1",
    imageUrl: "",
    visible: true,
    assistant: "ade",
    exportGuide: { providerSlug: "ade" },
    profile: {
      campusLocationContext: "Lyon",
      formations: ["Licence Informatique", "Master Informatique"],
    },
  },
  {
    id: "school-insa",
    name: "INSA Lyon",
    code: "insa-lyon",
    seoUrl: "/ecoles/insa-lyon",
    imageUrl: "",
    visible: true,
    assistant: "ade",
    exportGuide: { providerSlug: "ade" },
    profile: {
      campusLocationContext: "Villeurbanne",
      formations: ["Génie Informatique"],
    },
  },
]

const sharedEvents = [
  {
    uid: "e2e-ev-1",
    title: "Algorithmique & Structures de données",
    startsAt: at(0, 8, 30),
    endsAt: at(0, 10, 30),
    location: "Amphi Turing",
    teachers: ["Prof. Claire Martin"],
    description: "Support de cours sur https://example.com/algo",
    color: "#E91E63",
    type: "LECTURE",
    allDay: false,
    tags: [{ name: "CM", color: "#E91E63" }],
  },
  {
    uid: "e2e-ev-2",
    title: "TP Compilation · Groupe A",
    startsAt: at(1, 14, 0),
    endsAt: at(1, 16, 0),
    location: "Labo Info 3",
    teachers: ["M. Antoine Moreau"],
    description: "Analyseur syntaxique.",
    color: "#8B5CF6",
    type: "PRACTICAL",
    allDay: false,
    tags: [{ name: "TP", color: "#8B5CF6" }],
  },
  {
    uid: "e2e-ev-4",
    title: "TP Compilation · Groupe A",
    startsAt: at(2, 14, 0),
    endsAt: at(2, 16, 0),
    location: "Labo Info 3",
    teachers: ["M. Antoine Moreau"],
    description: "Analyseur syntaxique, suite.",
    color: "#8B5CF6",
    type: "PRACTICAL",
    allDay: false,
    tags: [{ name: "TP", color: "#8B5CF6" }],
  },
  {
    uid: "e2e-ev-3",
    title: "Journée Portes Ouvertes",
    startsAt: at(3, 0, 0),
    endsAt: at(4, 0, 0),
    location: "Campus Doua",
    teachers: [],
    description: "Conférences toute la journée.",
    color: "#06B6D4",
    type: "OTHER",
    allDay: true,
    tags: [{ name: "Campus", color: "#06B6D4" }],
  },
]

/** A calendar whose list of subjects is higher than a phone. */
const MANY_SUBJECTS_URL = "https://ent.example.com/many-subjects.ics"
const manySubjects = Array.from({ length: 16 }, (_, index) => ({
  ...sharedEvents[0]!,
  uid: `e2e-many-${index + 1}`,
  title: `Cours ${index + 1}`,
  startsAt: at(index % 4, 8 + Math.floor(index / 4)),
  endsAt: at(index % 4, 9 + Math.floor(index / 4)),
}))

/** The classes of a calendar as the school gives them now. */
function eventsOf(token: string) {
  const [url = ""] = [...tokensByUrl].find(([, saved]) => saved === token) ?? []
  if (url === MANY_SUBJECTS_URL) return manySubjects
  const changes = changesByUrl.get(url) ?? {}
  const later = (date: string) =>
    new Date(Date.parse(date) + 2 * 60 * 60_000).toISOString()
  return sharedEvents
    .filter(({ uid }) => changes[uid] !== "gone")
    .map((event) =>
      changes[event.uid] === "moved"
        ? {
            ...event,
            startsAt: later(event.startsAt),
            endsAt: later(event.endsAt),
          }
        : event,
    )
}

function parseJsonRecord(raw: string): Record<string, unknown> {
  const value: unknown = JSON.parse(raw || "{}")
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** Repeating an event is open, and accounts are not there yet. */
const CLIENT_CONFIGURATION = {
  sync: { enabled: false, minimumVersion: null },
  signIn: { offered: false, minimumVersion: null },
  newAccounts: { enabled: false },
  repeat: { offered: true, minimumVersion: null },
}

const server = createServer((req, res) => {
  const chunks: Buffer[] = []
  req.on("data", (chunk: Buffer) => chunks.push(chunk))
  req.on("end", () => {
    const raw = Buffer.concat(chunks).toString("utf8")
    res.setHeader("Content-Type", "application/json")

    if (req.method === "GET" && req.url === "/health") {
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (req.method === "GET" && req.url === "/__test/sync-tokens") {
      res.end(JSON.stringify({ tokens: [...requestedSyncTokens] }))
      return
    }
    if (req.method === "POST" && req.url === "/__test/changes") {
      const { url, changes } = parseJsonRecord(raw)
      changesByUrl.set(url as string, changes as Record<string, Change>)
      res.end(JSON.stringify({ ok: true }))
      return
    }
    if (req.method === "GET" && req.url === "/v1/client-configuration") {
      res.end(JSON.stringify(CLIENT_CONFIGURATION))
      return
    }
    if (req.method === "GET" && req.url === "/schools") {
      res.end(JSON.stringify({ schools }))
      return
    }
    if (req.method === "POST" && req.url === "/schools/search") {
      const parsed = parseJsonRecord(raw)
      const seoUrl = typeof parsed.seoUrl === "string" ? parsed.seoUrl : ""
      res.end(JSON.stringify(schools.filter((s) => s.seoUrl === seoUrl)))
      return
    }
    if (req.method === "POST" && req.url === "/calendars") {
      const parsed = parseJsonRecord(raw)
      const url = typeof parsed.url === "string" ? parsed.url.trim() : ""
      if (!url) {
        res.statusCode = 400
        res.end(JSON.stringify({ message: "Invalid url" }))
        return
      }
      // Like the real server: a school id or a school name, even an empty one.
      if (
        typeof parsed.schoolId !== "string" &&
        typeof parsed.schoolName !== "string"
      ) {
        res.statusCode = 400
        res.end(JSON.stringify({ message: "Missing school id or name" }))
        return
      }
      const requestedName =
        typeof parsed.name === "string" ? parsed.name : undefined
      const token = resolveOrCreateTokenForUrl(url, requestedName)
      res.end(JSON.stringify({ token }))
      return
    }
    if (req.method === "POST" && req.url === "/v1/calendars/sync") {
      const parsed = parseJsonRecord(raw)
      const tokens = Array.isArray(parsed.tokens)
        ? parsed.tokens.filter((t): t is string => typeof t === "string")
        : []
      for (const token of tokens) requestedSyncTokens.add(token)
      const matched = tokens
        .map((token) => ({ token, name: resolveCalendarName(token) }))
        .filter(
          (entry): entry is { token: string; name: string } =>
            entry.name !== null,
        )
        .map(({ token, name }) => ({
          calendar: {
            id: token === SHARED_TOKEN ? "cal-shared-e2e" : `cal-${token}`,
            token,
            name,
            schoolId: "school-lyon1",
            schoolName: "Université Claude Bernard Lyon 1",
            lastUpdatedAt: new Date().toISOString(),
          },
          events: eventsOf(token),
        }))
      const calendars = [
        ...matched,
        ...tokens.flatMap((token) => recorded.get(token) ?? []),
      ]
      const found = new Set(calendars.map(({ calendar }) => calendar.token))
      const statuses = tokens.map((token) => ({
        token,
        status: found.has(token) ? "found" : "not_found",
      }))
      res.end(JSON.stringify({ calendars, statuses }))
      return
    }
    if (req.method === "PATCH" && req.url?.startsWith("/v1/calendars/")) {
      const token = decodeURIComponent(req.url.slice("/v1/calendars/".length))
      if (resolveCalendarName(token) === null) {
        res.statusCode = 404
        res.end(JSON.stringify({ message: "Not found" }))
        return
      }
      const parsed = parseJsonRecord(raw)
      if (typeof parsed.name !== "string") {
        res.statusCode = 400
        res.end(JSON.stringify({ message: "Invalid name" }))
        return
      }
      const trimmed = parsed.name.trim()
      if (trimmed.length > 100) {
        res.statusCode = 400
        res.end(JSON.stringify({ message: "Name too long" }))
        return
      }
      calendarNames.set(token, trimmed)
      res.end(
        JSON.stringify({
          id: token === SHARED_TOKEN ? "cal-shared-e2e" : `cal-${token}`,
          token,
          name: trimmed,
          schoolId: "school-lyon1",
          schoolName: "Université Claude Bernard Lyon 1",
          lastUpdatedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        }),
      )
      return
    }

    res.statusCode = 404
    res.end(JSON.stringify({ message: "Not found" }))
  })
})

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Mock backend listening on http://127.0.0.1:${PORT}`)
})

const shutdown = () => {
  server.closeAllConnections()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 200).unref()
}
process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)
