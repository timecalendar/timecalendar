/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import {
  getClassMarkKey,
  type ClassCopy,
} from "@timecalendar/client-core/classes"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import type { SyncStatus } from "@timecalendar/client-core/sync"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { createServer, request as httpRequest, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"

import { calendarSyncControllerCreateCalendar } from "@/api/generated/calendars/calendars"
import {
  type StudentEdit,
  syncStorage,
  writeStudentEdits,
  writeSyncOperations,
} from "@/db"
import {
  readClaims,
  readIdToken,
} from "@/features/account/data/session/id-token"
import { eraseIdentity } from "@/features/account/data/session/identity"
import { addCalendarFromToken } from "@/features/calendar-sources/data/user-calendars/add-from-token"
import { saveTaskPositionsAtStart } from "@/features/event-checklists/data"
import { EDIT_WAIT_MS } from "@/features/sync/data/runner"
import {
  type AppUnderTest,
  type Disk,
  openApp,
  readDisk,
  writeDisk,
} from "@/test-support/account-phone"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import { resetLoginServer } from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

/**
 * Phones without screens, opened one after the other, on
 * one account of a real server and a real login server. The session, the engine, the
 * database and the calls are those of the app. The normal run does not match this file.
 *
 * It needs a server with accounts switched on (`pnpm worker up`), and makes its own
 * students, with invented addresses:
 *
 *     API_URL=<backend> pnpm exec jest --config tools/two-phones/jest.config.js --runInBand tools/two-phones/two-phones.e2e-spec.ts
 */
const mockApi = process.env.API_URL ?? ""
const mockIssuer = `http://localhost:${process.env.TIMECALENDAR_KEYCLOAK_PORT ?? "37293"}/realms/timecalendar`
const TOKENS = path.join(__dirname, "../../../server/keycloak/tokens.mjs")
const CLIENT = "timecalendar-mobile"

/** "An edit sent by one phone is on the other within ten seconds of opening it." */
const LIMIT_MS = 10_000

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
jest.mock("@/api/config", () => ({ getApiBaseUrl: () => mockApi }))
jest.mock("@/features/account/data/session/login-settings", () => ({
  getIssuer: () => mockIssuer,
}))

// ---------- the network ----------

type Sent = { url: string; status: number; bytes: number }
const sent: Sent[] = []
/** Every address asked, from the moment a request leaves. */
const asked: string[] = []

/** What stands between the phone and the server, null when nothing does. */
let between: ((url: string, bytes: number) => Response | null) | null = null

const toResponse = (
  status: number,
  text: string,
  headers: Record<string, unknown> = {},
) =>
  ({
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    text: () => Promise.resolve(text),
  }) as unknown as Response

/** The `fetch` of Expo is native code. */
const send = (url: string, init: RequestInit = {}) =>
  new Promise<Response>((resolve, reject) => {
    asked.push(url)
    if (!onlineManager.isOnline())
      return reject(new TypeError("Network request failed"))
    const body = Buffer.from((init.body as string | undefined) ?? "")
    const other = between?.(url, body.length)
    if (other) return resolve(other)
    const outgoing = httpRequest(
      url,
      {
        method: init.method ?? "GET",
        headers: {
          ...(init.headers as Record<string, string>),
          "Content-Length": body.length,
        },
      },
      (incoming) => {
        const chunks: Buffer[] = []
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
        incoming.on("error", reject)
        incoming.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8")
          const status = incoming.statusCode ?? 0
          sent.push({ url, status, bytes: body.length })
          resolve(toResponse(status, text, incoming.headers))
        })
      },
    )
    outgoing.on("error", reject)
    outgoing.end(body)
  })

// ---------- the school ----------

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//TimeCalendar//two phones//EN
BEGIN:VEVENT
UID:maths
DTSTAMP:20270101T000000Z
DTSTART:20270111T080000Z
DTEND:20270111T100000Z
SUMMARY:Maths
LOCATION:B12
END:VEVENT
END:VCALENDAR
`.replaceAll("\n", "\r\n")

const MATHS: ClassCopy = {
  uid: "maths",
  title: "Maths",
  titleKey: normalizeSubjectKey("Maths"),
  start: "2027-01-11T08:00:00Z",
  end: "2027-01-11T10:00:00Z",
  location: "B12",
  calendarId: null,
  hadTwin: false,
}
const MATHS_MARK = getClassMarkKey(MATHS)!

let school: Server

/** A calendar of its own at each call: the address is part of what it is. */
async function importCalendar(name: string): Promise<void> {
  const { port } = school.address() as AddressInfo
  const { token } = await calendarSyncControllerCreateCalendar({
    url: `http://127.0.0.1:${port}/${randomUUID()}.ics`,
    name,
    customData: null,
    schoolName: "Ecole du Vent",
  })
  await addCalendarFromToken(token)
}

// ---------- the students and the phones ----------

type SignedIn = Parameters<AppUnderTest["signIn"]>[0]

/** A new session of this student, through the real pages. */
function signInAs(email?: string): SignedIn & { email: string } {
  const args = [TOKENS, "--client", "phone"]
  const answer = JSON.parse(
    execFileSync(
      process.execPath,
      [...args, ...(email ? ["--email", email] : ["--new"])],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ),
  ) as Record<string, string>
  const idToken = answer.id_token!
  const nonce = String(readClaims(idToken)?.nonce)
  const attempt = { issuer: mockIssuer, nonce } as Parameters<
    typeof readIdToken
  >[1]
  const identity = readIdToken(idToken, attempt, CLIENT)
  if (identity === null || identity === "wrongClock")
    throw new Error("The login server gave no usable identity")
  const refreshToken = answer.refresh_token!
  return {
    email: answer.email!,
    identity,
    open: () => ({
      session: { issuer: mockIssuer, clientId: CLIENT, refreshToken },
      tokens: {
        accessToken: answer.access_token!,
        refreshToken,
        idToken,
        expiresIn: Number(answer.expires_in),
      },
    }),
  }
}

let database: NodeExpoDatabase

type Phone = {
  disk: Disk | null
  /** Opens the app, lets the student use it, and closes it. */
  use: (what: (app: AppUnderTest) => Promise<void>) => Promise<void>
}

/** There is one database in this process: a phone is what it has on its disk. */
function newPhone(): Phone {
  const phone: Phone = {
    disk: null,
    use: async (what) => {
      clearAppDatabase(database)
      resetLoginServer()
      eraseIdentity()
      if (phone.disk) writeDisk(database, phone.disk)
      saveTaskPositionsAtStart()
      const app = await openApp()
      try {
        await what(app)
      } finally {
        app.stop()
        phone.disk = readDisk(database)
      }
    },
  }
  return phone
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The time it took, in milliseconds. */
async function until(
  what: string,
  isTrue: () => boolean | Promise<boolean>,
  limit = LIMIT_MS,
): Promise<number> {
  const start = performance.now()
  while (!(await isTrue())) {
    if (performance.now() - start > limit)
      throw new Error(`Waited ${limit} ms in vain for: ${what}`)
    await sleep(20)
  }
  return Math.round(performance.now() - start)
}

const untilStatus = (app: AppUnderTest, ...statuses: SyncStatus[]) =>
  until(`${statuses.join(" or ")}`, () =>
    statuses.includes(app.account.client.getState().status),
  )

/** What the student sees, by kind and id. */
async function read(): Promise<Record<string, Record<string, unknown>>> {
  const { records } = await syncStorage.read("all")
  return Object.fromEntries(
    records
      .map(
        ({ kind, record, fields }) =>
          [`${kind}/${record}`, { ...fields }] as const,
      )
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )
}

const queueLength = async () => (await syncStorage.read([])).queue.length

/** Without the sheet: the answer when there is a question. */
async function join(app: AppUnderTest, choice?: "add" | "doNotAdd") {
  const { joining } = app
  await until(
    "the account is read",
    () => joining.getState().step !== "reading",
    30_000,
  )
  if (choice) {
    expect(joining.getState().step).toBe("ask")
    joining.answer(choice)
  }
  await until("the joining ends", () => joining.getState().step === "done")
  joining.leave()
}

const measures: Record<string, number | string> = {}

beforeAll(async () => {
  if (!mockApi) throw new Error("API_URL is missing: see `pnpm worker status`")
  database = await migrateAppDatabase()
  // The app logs each request in development.
  jest.spyOn(console, "log").mockImplementation(() => undefined)
  jest.spyOn(globalThis, "fetch").mockImplementation(send as never)
  school = createServer((_, response) => {
    response.setHeader("content-type", "text/calendar")
    response.end(ICS)
  })
  await new Promise<void>((resolve) =>
    school.listen(0, "127.0.0.1", () => resolve()),
  )
})

beforeEach(() => {
  between = null
  onlineManager.setOnline(true)
  sent.length = 0
  asked.length = 0
})

afterAll(() => {
  school.close()
  process.stdout.write(`${JSON.stringify(measures, null, 2)}\n`)
})

const EVENT = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f51"
const TASK = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f52"
const CLASS_TASK = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f53"
const SUBJECT = normalizeSubjectKey("Maths")

/** An event of the student. */
const create = (title: string) =>
  writeStudentEdits([
    {
      do: "create",
      kind: "personalEvent",
      record: randomUUID(),
      fields: {
        title,
        color: "#112233",
        time: {
          startsAt: "2027-01-13T08:00:00Z",
          endsAt: "2027-01-13T09:00:00Z",
        },
      },
    },
  ])

const oneOfEachKind: StudentEdit[] = [
  {
    do: "change",
    kind: "subject",
    record: SUBJECT,
    fields: { rawTitle: "Maths", title: "Algèbre", note: "Salle B12" },
  },
  {
    do: "change",
    kind: "classMark",
    record: MATHS_MARK,
    fields: { class: MATHS, hidden: true },
  },
  {
    do: "create",
    kind: "personalEvent",
    record: EVENT,
    fields: {
      title: "Dentiste",
      color: "#112233",
      time: {
        startsAt: "2027-01-12T08:00:00Z",
        endsAt: "2027-01-12T09:00:00Z",
      },
    },
  },
  {
    do: "create",
    kind: "task",
    record: TASK,
    fields: { owner: { personalEvent: EVENT }, text: "Prendre la carte" },
  },
  {
    do: "create",
    kind: "task",
    record: CLASS_TASK,
    fields: { owner: { class: MATHS }, text: "Exercice 3" },
  },
]

/** Another value of each kind. `calendar`: the id of the subscription. */
const changesOfEachKind = (calendar: string, by: string): StudentEdit[] => [
  {
    do: "change",
    kind: "calendar",
    record: calendar,
    fields: { name: `Licence de ${by}`, color: "#445566" },
  },
  {
    do: "change",
    kind: "subject",
    record: SUBJECT,
    fields: { note: `Note de ${by}` },
  },
  {
    do: "change",
    kind: "classMark",
    record: MATHS_MARK,
    fields: { exam: by === "A" ? "forced" : "dismissed" },
  },
  {
    do: "change",
    kind: "personalEvent",
    record: EVENT,
    fields: { title: `Dentiste de ${by}` },
  },
  {
    do: "change",
    kind: "task",
    record: TASK,
    fields: { text: `Carte de ${by}`, done: by === "A" },
  },
]

const KINDS = ["calendar", "classMark", "personalEvent", "subject", "task"]

const calendarOf = (records: Record<string, unknown>) =>
  Object.keys(records)
    .find((key) => key.startsWith("calendar/"))!
    .split("/")[1]!

it("joins two phones, and carries each kind both ways", async () => {
  const student = signInAs()
  const [a, b] = [newPhone(), newPhone()]
  let onA: Awaited<ReturnType<typeof read>> = {}

  await a.use(async (app) => {
    await importCalendar("Licence")
    writeStudentEdits(oneOfEachKind)
    const before = await read()
    await app.signIn(student)
    await join(app, "add")
    await untilStatus(app, "upToDate")
    onA = await read()
    expect(Object.keys(onA)).toEqual(Object.keys(before))
    expect(new Set(Object.keys(onA).map((key) => key.split("/")[0]))).toEqual(
      new Set(KINDS),
    )
  })
  const calendar = calendarOf(onA)

  await b.use(async (app) => {
    const start = performance.now()
    await app.signIn(signInAs(student.email))
    await join(app)
    measures["empty phone joins, ms"] = Math.round(performance.now() - start)
    expect(await read()).toEqual(onA)
  })

  for (const [from, to, by] of [
    [a, b, "A"],
    [b, a, "B"],
  ] as const) {
    let edited: Awaited<ReturnType<typeof read>> = {}
    await from.use(async (app) => {
      await untilStatus(app, "upToDate")
      writeStudentEdits(changesOfEachKind(calendar, by))
      const ms = await until(
        "nothing waits any more",
        async () => (await queueLength()) === 0,
      )
      measures[`five kinds sent by ${by}, ms`] = ms
      edited = await read()
      expect(JSON.stringify(edited)).toContain(`Licence de ${by}`)
    })
    const before = sent.length
    await to.use(async () => {
      const ms = await until(
        `the five edits of ${by}`,
        async () => JSON.stringify(await read()) === JSON.stringify(edited),
      )
      measures[`five kinds of ${by} seen after the opening, ms`] = ms
      expect(ms).toBeLessThan(LIMIT_MS)
    })
    expect(sent.length).toBeGreaterThan(before)
  }

  // A deletion goes too, and takes the task of the event with it.
  await a.use(async () => {
    writeStudentEdits([{ do: "delete", kind: "personalEvent", record: EVENT }])
    await until("it is sent", async () => (await queueLength()) === 0)
  })
  await b.use(async () => {
    await until(
      "the event and its task are gone",
      async () => !(`personalEvent/${EVENT}` in (await read())),
    )
    expect(Object.keys(await read())).not.toContain(`task/${TASK}`)
    expect(Object.keys(await read())).toContain(`task/${CLASS_TASK}`)
  })
}, 120_000)

it("keeps what is typed in airplane mode, and sends it later", async () => {
  const student = signInAs()
  const [a, b] = [newPhone(), newPhone()]
  await a.use(async (app) => {
    writeStudentEdits(oneOfEachKind)
    await app.signIn(student)
    await join(app, "add")
    await untilStatus(app, "upToDate")
  })
  await b.use(async (app) => {
    await app.signIn(signInAs(student.email))
    await join(app)
  })

  const note = (text: string): StudentEdit => ({
    do: "change",
    kind: "subject",
    record: SUBJECT,
    fields: { note: text },
  })
  const noteHere = async () => (await read())[`subject/${SUBJECT}`]?.note

  onlineManager.setOnline(false)
  await b.use(async (app) => {
    writeStudentEdits([
      note("Écrit dans l'avion"),
      {
        do: "change",
        kind: "personalEvent",
        record: EVENT,
        fields: { location: "Porte 4" },
      },
    ])
    await untilStatus(app, "offline")
    expect(await noteHere()).toBe("Écrit dans l'avion")
    expect(await queueLength()).toBeGreaterThan(0)
  })
  onlineManager.setOnline(true)

  // Meanwhile the other phone changes another field of the same event.
  await a.use(async () => {
    writeStudentEdits([
      {
        do: "change",
        kind: "personalEvent",
        record: EVENT,
        fields: { title: "Dentiste, dent du fond" },
      },
    ])
    await until("it is sent", async () => (await queueLength()) === 0)
  })

  // The app was killed in the plane. The text is still there before any answer.
  onlineManager.setOnline(false)
  await b.use(async (app) => {
    expect(await noteHere()).toBe("Écrit dans l'avion")
    onlineManager.setOnline(true)
    measures["sent after airplane mode, ms"] = await until(
      "nothing waits any more",
      async () => (await queueLength()) === 0,
    )
    await untilStatus(app, "upToDate")
    expect((await read())[`personalEvent/${EVENT}`]).toMatchObject({
      title: "Dentiste, dent du fond",
      location: "Porte 4",
    })
  })
  await a.use(async () => {
    await until(
      "the note of the plane",
      async () => (await noteHere()) === "Écrit dans l'avion",
    )
    expect((await read())[`personalEvent/${EVENT}`]).toMatchObject({
      title: "Dentiste, dent du fond",
      location: "Porte 4",
    })
  })
}, 120_000)

it("keeps on screen a text that the server refuses, until the student corrects it", async () => {
  const student = signInAs()
  const [a, b] = [newPhone(), newPhone()]
  const type = (fields: { title?: string; location?: string }) =>
    writeStudentEdits([
      { do: "change", kind: "personalEvent", record: EVENT, fields },
    ])
  const eventHere = async () => (await read())[`personalEvent/${EVENT}`]
  const TOO_LONG = "Dentiste ".repeat(1_000).trim()

  await a.use(async (app) => {
    writeStudentEdits(oneOfEachKind)
    await app.signIn(student)
    await join(app, "add")
    await untilStatus(app, "upToDate")
    type({ title: TOO_LONG })
    await untilStatus(app, "itemsRefused")
    expect(await eventHere()).toMatchObject({ title: TOO_LONG })
    expect(await app.account.client.listRefused()).toHaveLength(1)
  })

  // The other phone changes the same title, and a field that was accepted before.
  await b.use(async (app) => {
    await app.signIn(signInAs(student.email))
    await join(app)
    expect(await eventHere()).toMatchObject({ title: "Dentiste" })
    type({ title: "Dentiste de B", location: "Porte 4" })
    await until("it is sent", async () => (await queueLength()) === 0)
  })
  await a.use(async (app) => {
    await until(
      "the place typed on B",
      async () => (await eventHere())?.location === "Porte 4",
    )
    expect(await eventHere()).toMatchObject({ title: TOO_LONG })
    type({ title: "Dentiste de A" })
    await untilStatus(app, "upToDate")
    expect(await queueLength()).toBe(0)
  })

  // Accepted now: the next text of the other phone takes its place.
  await b.use(async () => {
    await until(
      "the corrected title",
      async () => (await eventHere())?.title === "Dentiste de A",
    )
    type({ title: "Dentiste, 9 h" })
    await until("it is sent", async () => (await queueLength()) === 0)
  })
  await a.use(async () => {
    await until(
      "the last title of B",
      async () => (await eventHere())?.title === "Dentiste, 9 h",
    )
  })
}, 120_000)

it("brings a deleted event back whole, though the server does not know one of its fields", async () => {
  const student = signInAs()
  const [a, b] = [newPhone(), newPhone()]
  const repeat = { every: "week", until: "2027-06-30" }
  let back = ""

  await a.use(async (app) => {
    writeStudentEdits(oneOfEachKind)
    await app.signIn(student)
    await join(app, "add")
    await untilStatus(app, "upToDate")
    // As a newer server would have sent it.
    writeSyncOperations([
      { do: "put", kind: "personalEvent", record: EVENT, fields: { repeat } },
    ])
    const { [`personalEvent/${EVENT}`]: before } = await read()
    expect(before).toMatchObject({ title: "Dentiste", repeat })
    const { undo } = writeStudentEdits([
      { do: "delete", kind: "personalEvent", record: EVENT },
    ])
    back = writeStudentEdits(undo).records[0]!.record
    expect(back).not.toBe(EVENT)

    // That field alone is refused: no reason stands on the whole item.
    await untilStatus(app, "itemsRefused")
    const { queue } = await syncStorage.read([])
    expect(queue).toEqual([
      expect.objectContaining({
        record: back,
        refused: [{ field: "repeat", reason: "unknown_field" }],
      }),
    ])
    expect((await read())[`personalEvent/${back}`]).toEqual(before)
  })

  await b.use(async (app) => {
    await app.signIn(signInAs(student.email))
    await join(app)
    const { [`personalEvent/${back}`]: event, ...others } = await read()
    expect(event).toEqual({
      title: "Dentiste",
      color: "#112233",
      time: {
        startsAt: "2027-01-12T08:00:00Z",
        endsAt: "2027-01-12T09:00:00Z",
      },
    })
    expect(Object.keys(others)).not.toContain(`personalEvent/${EVENT}`)
    // Its task followed it.
    expect(Object.values(others)).toContainEqual(
      expect.objectContaining({ owner: { personalEvent: back } }),
    )
  })
}, 120_000)

const HOTEL = "<html><body>Bienvenue à l'hôtel. Acceptez les conditions.</body>"

it("loses nothing to a hotel Wi-Fi page, a refused size or a full phone", async () => {
  const student = signInAs()
  const [a, b] = [newPhone(), newPhone()]
  const events = Array.from({ length: 60 }, (_, index): StudentEdit => ({
    do: "create",
    kind: "personalEvent",
    record: randomUUID(),
    fields: {
      title: `Révision ${index}`,
      color: "#112233",
      description: "x".repeat(400),
      time: {
        startsAt: "2027-02-01T08:00:00Z",
        endsAt: "2027-02-01T09:00:00Z",
      },
    },
  }))
  let onA: Awaited<ReturnType<typeof read>> = {}

  await a.use(async (app) => {
    writeStudentEdits(events)
    const before = await read()

    // The page of the Wi-Fi answers in place of our server, with a 200.
    between = (url) => (url.startsWith(mockApi) ? toResponse(200, HOTEL) : null)
    await app.signIn(student)
    await until(
      "the joining fails",
      () => app.joining.getState().step === "failed",
    )
    expect(await read()).toEqual(before)
    expect(sent.filter(({ url }) => url.startsWith(mockApi))).toEqual([])
    between = null
    app.joining.retry()
    await until("the question", () => app.joining.getState().step === "ask")

    // A proxy in front of the server refuses the size, whatever ours accepts.
    const LIMIT_BYTES = 20_000
    const refused: number[] = []
    between = (url, bytes) => {
      if (!url.endsWith("/v1/sync") || bytes < LIMIT_BYTES) return null
      refused.push(bytes)
      return toResponse(
        413,
        JSON.stringify({ statusCode: 413, code: "TOO_LARGE", message: "" }),
      )
    }
    app.joining.answer("add")
    await until(
      "the joining ends",
      () => app.joining.getState().step === "done",
    )
    await until("nothing waits any more", async () => {
      return (await queueLength()) === 0
    })
    expect(refused.length).toBeGreaterThan(0)
    measures["sizes refused, then sent in parts, bytes"] = refused.join(", ")
    onA = await read()
    expect(onA).toEqual(before)
  })

  // The disk of the second phone has no room for the download.
  await b.use(async (app) => {
    const { sqlite } = database
    // Without the pages that other phones left free.
    sqlite.exec("VACUUM")
    const { page_count: pages } = sqlite.prepare("PRAGMA page_count").get() as {
      page_count: number
    }
    sqlite.exec(`PRAGMA max_page_count = ${pages}`)
    try {
      await app.signIn(signInAs(student.email))
      await until(
        "the joining fails",
        () => app.joining.getState().step === "failed",
      )
      expect(app.joining.getState()).toMatchObject({ reason: "noSpace" })
      expect(await read()).toEqual({})
    } finally {
      sqlite.exec("PRAGMA max_page_count = 1073741823")
    }
    app.joining.retry()
    await until(
      "the joining ends",
      () => app.joining.getState().step === "done",
    )
    expect(await read()).toEqual(onA)
  })
}, 120_000)

it("asks for nothing without an account", async () => {
  await newPhone().use(async () => {
    writeStudentEdits(oneOfEachKind)
    // Longer than an edit waits before it leaves.
    await sleep(EDIT_WAIT_MS + 2_000)
    expect(asked).toEqual([])
  })
}, 60_000)

it("gives nothing of a student to the next one on the same phone", async () => {
  const lea = signInAs()
  const tom = signInAs()
  const phone = newPhone()
  let ofLea = {}
  await phone.use(async (app) => {
    writeStudentEdits(oneOfEachKind)
    await app.signIn(lea)
    await join(app, "add")
    await untilStatus(app, "upToDate")
    ofLea = await read()
    expect(Object.keys(ofLea)).toHaveLength(oneOfEachKind.length)

    await app.signIn(tom)
    await until("the question", () => app.joining.getState().step === "ask")
    expect(app.joining.getState()).toMatchObject({
      sheet: { isFromOtherAccount: true },
    })
    await join(app, "doNotAdd")
    await untilStatus(app, "upToDate")
    expect(await read()).toEqual({})
    create("Judo")
    await until("it is sent", async () => (await queueLength()) === 0)
  })

  // Each account, on a new phone.
  await newPhone().use(async (app) => {
    await app.signIn(signInAs(tom.email))
    await join(app)
    const records = Object.values(await read())
    expect(records.map(({ title }) => title)).toEqual(["Judo"])
  })
  await newPhone().use(async (app) => {
    await app.signIn(signInAs(lea.email))
    await join(app)
    expect(await read()).toEqual(ofLea)
  })
}, 120_000)

it("moves nothing when there is data on both sides, until the app can put it together", async () => {
  const email = signInAs().email
  await newPhone().use(async (app) => {
    writeStudentEdits(oneOfEachKind)
    await app.signIn(signInAs(email))
    await join(app, "add")
    await untilStatus(app, "upToDate")
  })
  await newPhone().use(async (app) => {
    create("Oral")
    const before = await read()
    await app.signIn(signInAs(email))
    await until("the question", () => app.joining.getState().step === "ask")
    expect(app.joining.getState()).toMatchObject({ sheet: { account: "full" } })
    expect(app.joining.cancel()).toBe(true)
    await untilStatus(app, "signedOut")
    expect(await read()).toEqual(before)
  })
}, 120_000)
