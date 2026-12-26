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
import { type StudentEdit, syncStorage, writeStudentEdits } from "@/db"
import {
  readClaims,
  readIdToken,
} from "@/features/account/data/session/id-token"
import { eraseIdentity } from "@/features/account/data/session/identity"
import { addCalendarFromToken } from "@/features/calendar-sources/data/user-calendars/add-from-token"
import { saveTaskPositionsAtStart } from "@/features/event-checklists/data"
import { remove, STORAGE_KEYS } from "@/storage"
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

// The phones of the scripts in this folder: the app without its screens, on SQLite, with
// the real session, against a real server and a real login server. `mocks.ts` replaces
// the native parts. A test file that imports this one gets the hooks below.

export const API_URL = process.env.API_URL ?? ""
const ISSUER = `http://localhost:${process.env.TIMECALENDAR_KEYCLOAK_PORT ?? "37293"}/realms/timecalendar`
export const DATABASE_URL = process.env.DATABASE_URL ?? ""
const TOKENS = path.join(__dirname, "../../../server/keycloak/tokens.mjs")
const CLIENT = "timecalendar-mobile"

/** "An edit sent by one phone is on the other within ten seconds of opening it." */
export const LIMIT_MS = 10_000

// ---------- the network ----------

type Sent = { url: string; status: number; bytes: number }
export const sent: Sent[] = []
/** Every address asked, from the moment a request leaves. */
export const asked: string[] = []

export const network: {
  /** What stands between the phone and the server, null when nothing does. */
  between: ((url: string, bytes: number) => Response | null) | null
} = { between: null }

export const toResponse = (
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
export const send = (url: string, init: RequestInit = {}) =>
  new Promise<Response>((resolve, reject) => {
    asked.push(url)
    if (!onlineManager.isOnline())
      return reject(new TypeError("Network request failed"))
    const body = Buffer.from((init.body as string | undefined) ?? "")
    const other = network.between?.(url, body.length)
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

export const MATHS: ClassCopy = {
  uid: "maths",
  title: "Maths",
  titleKey: normalizeSubjectKey("Maths"),
  start: "2027-01-11T08:00:00Z",
  end: "2027-01-11T10:00:00Z",
  location: "B12",
  calendarId: null,
  hadTwin: false,
}
export const MATHS_MARK = getClassMarkKey(MATHS)!

let school: Server

/** A calendar of its own at each call, unless the address is given: it says which one it is. */
export async function importCalendar(
  name: string,
  address: string = randomUUID(),
): Promise<void> {
  await addCalendarFromToken(await sendLink(name, address))
}

/** The server reads this address of the school. Returns the token of the calendar. */
export async function sendLink(name: string, address: string): Promise<string> {
  const { port } = school.address() as AddressInfo
  const { token } = await calendarSyncControllerCreateCalendar({
    url: `http://127.0.0.1:${port}/${address}.ics`,
    name,
    customData: null,
    schoolName: "Ecole du Vent",
  })
  return token
}

// ---------- the students and the phones ----------

type SignedIn = Parameters<AppUnderTest["signIn"]>[0]

/** A new session of this student, through the real pages. */
export function signInAs(
  email?: string,
): SignedIn & { email: string; subject: string } {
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
  const attempt = { issuer: ISSUER, nonce } as Parameters<typeof readIdToken>[1]
  const identity = readIdToken(idToken, attempt, CLIENT)
  if (identity === null || identity === "wrongClock")
    throw new Error("The login server gave no usable identity")
  const refreshToken = answer.refresh_token!
  return {
    email: answer.email!,
    subject: String(readClaims(idToken)?.sub),
    identity,
    open: () => ({
      session: { issuer: ISSUER, clientId: CLIENT, refreshToken },
      tokens: {
        accessToken: answer.access_token!,
        refreshToken,
        idToken,
        expiresIn: Number(answer.expires_in),
      },
    }),
  }
}

export let database: NodeExpoDatabase

export type Phone = {
  disk: Disk | null
  /** Opens the app, lets the student use it, and closes it. */
  use: (what: (app: AppUnderTest) => Promise<void>) => Promise<void>
}

/** There is one database in this process: a phone is what it has on its disk. */
export function newPhone(): Phone {
  const phone: Phone = {
    disk: null,
    use: async (what) => {
      clearAppDatabase(database)
      resetLoginServer()
      eraseIdentity()
      remove(STORAGE_KEYS.accountLeaving)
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

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** The time it took, in milliseconds. */
export async function until(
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

export const untilStatus = (app: AppUnderTest, ...statuses: SyncStatus[]) =>
  until(`${statuses.join(" or ")}`, () =>
    statuses.includes(app.account.client.getState().status),
  )

/** What the student sees, by kind and id. */
export async function read(): Promise<Record<string, Record<string, unknown>>> {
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

export const queueLength = async () => (await syncStorage.read([])).queue.length

/** Without the sheet: the answer when there is a question. */
export async function join(app: AppUnderTest, choice?: "add" | "doNotAdd") {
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

beforeAll(async () => {
  if (!API_URL || !DATABASE_URL)
    throw new Error("API_URL or DATABASE_URL is missing")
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

afterAll(() => {
  school.close()
})

beforeEach(() => {
  network.between = null
  onlineManager.setOnline(true)
  sent.length = 0
  asked.length = 0
})

export const EVENT = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f51"
export const TASK = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f52"
export const CLASS_TASK = "0b0a7a52-5d52-4a5e-8a3c-0f1f2f3f4f53"
export const SUBJECT = normalizeSubjectKey("Maths")

/** An event of the student. */
export const create = (title: string) =>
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

export const oneOfEachKind: StudentEdit[] = [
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

export const titles = async () =>
  Object.values(await read())
    .flatMap(({ title }) => (typeof title === "string" ? [title] : []))
    .sort()

/** A phone whose data is all in this account. */
/**
 * A sync can wait behind the one a test waited for, and `stop` does not end it: a phone
 * believed closed would still speak to the server, and write into the next phone.
 */
export async function closeForGood({ stop, account }: AppUnderTest) {
  stop()
  await account.client.syncNow()
}

export async function phoneOf(
  email: string,
  fill: () => unknown,
): Promise<Phone> {
  const phone = newPhone()
  await phone.use(async (app) => {
    await fill()
    await app.signIn(signInAs(email))
    await until("the account is read", () =>
      ["ask", "done"].includes(app.joining.getState().step),
    )
    await join(app, app.joining.getState().step === "ask" ? "add" : undefined)
    await untilStatus(app, "upToDate")
    await closeForGood(app)
  })
  return phone
}

export const untilSent = () =>
  until("nothing waits any more", async () => (await queueLength()) === 0)

export const runSql = (statement: string) =>
  execFileSync(
    "psql",
    [DATABASE_URL, "-qAt", "-v", "ON_ERROR_STOP=1", "-c", statement],
    { encoding: "utf8" },
  )
