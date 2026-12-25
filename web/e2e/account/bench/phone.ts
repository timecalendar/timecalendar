import { randomUUID } from "node:crypto"
import {
  AccountsApi,
  CalendarsApi,
  Configuration,
  SyncApi,
} from "@timecalendar/api-client"
import { compare } from "@timecalendar/client-core/sync/comparison"
import {
  createSyncClient,
  queueEdit,
} from "@timecalendar/client-core/sync/engine"
import { createMemoryStorage } from "@timecalendar/client-core/sync/testing"
import {
  type AnyChange,
  type Edit,
  ERROR_STATUS,
  type ErrorCode,
  type Fields,
  getPerson,
  type NetworkAnswer,
  PHONE_SYNC_FORMAT,
  type SyncAnswer,
  type SyncRequest,
} from "@timecalendar/client-core/sync"
import axios, { type AxiosResponse, isAxiosError } from "axios"
import { signIn } from "../../../../server/keycloak/tokens.mjs"
import type { Creation } from "./content"
import type { Site } from "./website"

// Another device of a student: the engine of the apps, with their session at the
// login server, and our real server. Its storage is in memory.

const HEADERS = {
  "TimeCalendar-Client":
    "TimeCalendar/4.0.0 (ios; build=1; channel=production; sync=1)",
}

const answerOf = <T>(call: Promise<AxiosResponse<unknown>>) =>
  call.then(
    ({ data }): NetworkAnswer<T> => ({ status: "ok", answer: data as T }),
    (error: unknown): NetworkAnswer<T> => {
      const response = isAxiosError(error) ? error.response : undefined
      const { code } = (response?.data ?? {}) as { code?: string }
      if (!code || !Object.hasOwn(ERROR_STATUS, code))
        return { status: "none", isOffline: !response }
      const seconds = Number(response?.headers["retry-after"])
      return {
        status: "error",
        code: code as ErrorCode,
        retryAfter: seconds || null,
      }
    },
  )

export async function startPhone(
  site: Site,
  email: string,
  method: "password" | "apple" = "password",
) {
  const { realm, server } = site
  const { access_token, issuer, sub } = await signIn({ realm, email, method })
  const person = getPerson(issuer, sub)
  const http = axios.create({ headers: HEADERS, timeout: 30_000 })
  const settings = new Configuration({ accessToken: access_token })
  const accounts = new AccountsApi(settings, server.url, http)
  const syncApi = new SyncApi(settings, server.url, http)
  const calendars = new CalendarsApi(new Configuration(), server.url, http)

  const storage = createMemoryStorage({
    keeps: "device",
    queueEdit,
    newId: randomUUID,
  })
  const readAccount = () => answerOf(accounts.getAccount())
  const sync = (request: SyncRequest<AnyChange>) =>
    answerOf<SyncAnswer>(syncApi.sync(request as never))
  const client = createSyncClient({
    storage,
    compare,
    server: server.url,
    whenDeleted: "keepData",
    format: PHONE_SYNC_FORMAT,
    platform: { now: Date.now, newId: randomUUID, random: Math.random },
    network: {
      sync,
      readAccount: () => answerOf(accounts.getAccount()),
      startAccount: (request) => answerOf(accounts.startAccount(request)),
      matchCalendars: (request) =>
        answerOf(
          accounts.matchCalendars({ ...request, tokens: [...request.tokens] }),
        ),
    },
  })
  await client.start()

  const idOfAccount = async () => {
    const { data } = await accounts.getAccount()
    return data.account?.id ?? null
  }

  return {
    person,
    client,
    storage,
    /** One request, as it is written here, without the engine. */
    send: sync,
    readAccount,
    idOfAccount,
    /** Joins the account, and adds what this phone holds. */
    join: async () => {
      const step = await client.beginJoin({
        person,
        method: "email",
        address: email,
      })
      const last = step.step === "ask" ? await client.answerJoin("add") : step
      if (last.step !== "done") throw new Error(JSON.stringify(last))
      await client.syncNow()
    },
    /** Saves what the student does, and sends it. */
    edit: async (...edits: readonly Edit[]) => {
      await storage.save(edits)
      return client.syncNow()
    },
    /** Reads a school link, as the import of the app does. */
    importCalendar: async (url: string, name: string): Promise<Creation> => {
      const { data: created } = await calendars.createCalendar({
        url,
        name,
        // Our server wants a school, and an empty name means none.
        schoolName: "",
        customData: null,
      })
      const { data } = await calendars.findCalendarByToken(created.token)
      return {
        do: "create",
        kind: "calendar",
        record: randomUUID(),
        fields: { name, visible: true },
        calendar: data,
      }
    },
    /** The items here, by kind, after reading the account. */
    read: async () => {
      await client.syncNow()
      const { records, queue } = await storage.read("all")
      const of = (kind: string) =>
        records
          .filter((item) => item.kind === kind)
          .map(({ record, fields }): { record: string; fields: Fields } => ({
            record,
            fields,
          }))
      return { of, records, queue }
    },
    deleteAccount: async () =>
      answerOf<{ apple: string }>(
        accounts.deleteAccount({
          account: (await idOfAccount()) ?? "",
          appleConfirmation: null,
        }),
      ),
  }
}

export type Phone = Awaited<ReturnType<typeof startPhone>>

/** The names of the events in the account, in the order of the alphabet. */
export const eventsOf = async (phone: Phone) => {
  const { of } = await phone.read()
  const titles = of("personalEvent").map(
    ({ fields }) => fields["title"] as string,
  )
  return titles.toSorted((a, b) => a.localeCompare(b))
}
