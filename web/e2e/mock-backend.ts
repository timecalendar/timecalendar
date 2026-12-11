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

const schools = [
  {
    id: "school-lyon1",
    name: "Université Claude Bernard Lyon 1",
    code: "lyon1",
    seoUrl: "/universites/lyon-1",
    imageUrl: "",
    visible: true,
    assistant: "ade",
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

function parseJsonRecord(raw: string): Record<string, unknown> {
  const value: unknown = JSON.parse(raw || "{}")
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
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
    if (req.method === "POST" && req.url === "/calendars/sync") {
      const parsed = parseJsonRecord(raw)
      const tokens = Array.isArray(parsed.tokens)
        ? parsed.tokens.filter((t): t is string => typeof t === "string")
        : []
      if (tokens.includes(SHARED_TOKEN)) {
        res.end(
          JSON.stringify([
            {
              calendar: {
                id: "cal-shared-e2e",
                token: SHARED_TOKEN,
                name: "L3 Informatique · Lyon 1",
                schoolId: "school-lyon1",
                schoolName: "Université Claude Bernard Lyon 1",
                lastUpdatedAt: new Date().toISOString(),
              },
              events: sharedEvents,
            },
          ]),
        )
        return
      }
      res.end(JSON.stringify([]))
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
