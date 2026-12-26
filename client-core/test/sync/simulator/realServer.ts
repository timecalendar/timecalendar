import { isDeepStrictEqual } from "node:util"
import {
  type MessagePort,
  receiveMessageOnPort,
  workerData,
} from "node:worker_threads"
import type {
  AccountAnswer,
  AnyRecord,
  CalendarMatchesAnswer,
  CalendarOnServer,
  ErrorCode,
  Fields,
  Restore,
  SyncAnswer,
} from "../../../src/sync/contract"
import { Violation } from "./judge"
import { createModel, type SimulatedServer } from "./server"
import type { WorldOptions } from "./world"

// The real server in the place of the model. `server/test/simulation` runs it in
// the main thread, and the scripts in another one. This thread sleeps while the
// server works, so nothing in the world moves during a request.
//
// The model answers each request too. Both must say the same: a difference is a
// violation, before the judge finds what it does to a text.

type Link = { readonly port: MessagePort; readonly signal: Int32Array }
type Served<T> = { answer: T } | { error: ErrorCode }

/** `ServerState` of the server, for one person. */
type AccountOnServer = {
  readonly person: string
  readonly account: {
    id: string
    epoch: string
    version: number
    restores: readonly Restore[]
  }
  readonly calendars: readonly { calendar: CalendarOnServer }[]
  readonly records: readonly {
    kind: string
    record: string
    version: number
    fields?: Record<string, { value: Fields[string] }>
    calendar?: string | null
    deleted?: true
  }[]
}

/** Bytes for the numbers of a page and one result, then for each item. */
const PAGE = { least: 500, item: 400 }

const byKey = (records: readonly AnyRecord[]) =>
  records.toSorted((a, b) => a.version - b.version)

const keyOf = ({ kind, record }: AnyRecord) => `${kind}/${record}`

/**
 * What a page of the server must hold when more follows. The two do not cut at the
 * same place. So: each record of the page, and each one up to its position. An answer
 * that asks the device to begin again holds none.
 */
function getPart(all: SyncAnswer, page: SyncAnswer): SyncAnswer {
  if (all.restart) return all
  const shown = new Set(page.records.map(keyOf))
  const { position } = page
  const records = all.records.filter(
    (one) => one.version <= position || shown.has(keyOf(one)),
  )
  return { ...all, records, position, more: true, count: null }
}

const plain = (value: unknown): unknown =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value))

/** False with a bug planted in the server: the judge has to see it alone. */
let isCompared = true

function checkSame(what: string, model: unknown, server: unknown): void {
  if (!isCompared || isDeepStrictEqual(plain(model), plain(server))) return
  throw new Violation(
    "MODEL",
    `${what}\n  the model: ${JSON.stringify(model)}\n  the server: ${JSON.stringify(server)}`,
  )
}

/** All but the time of the creation, which the database gives. */
function checkStatus(
  what: string,
  model: Served<AccountAnswer>,
  server: Served<AccountAnswer>,
): void {
  const read = (served: Served<AccountAnswer>) =>
    "error" in served
      ? served
      : { ...served.answer, account: served.answer.account?.id ?? null }
  checkSame(what, read(model), read(server))
}

/** The contract gives the matches no order: a device finds each one by its token. */
function sortMatches(
  served: Served<CalendarMatchesAnswer>,
): Served<CalendarMatchesAnswer> {
  if ("error" in served) return served
  const { answer } = served
  const matches = answer.matches.toSorted((a, b) =>
    a.token < b.token ? -1 : 1,
  )
  return { answer: { ...answer, matches } }
}

function createCaller({ port, signal }: Link, now: () => number) {
  return (name: string, ...given: readonly unknown[]): unknown => {
    Atomics.store(signal, 0, 0)
    port.postMessage(JSON.stringify({ name, now: now(), given }))
    Atomics.wait(signal, 0, 0)
    const { message } = receiveMessageOnPort(port) as { message: string }
    const { value, failure } = JSON.parse(message) as {
      value?: unknown
      failure?: string
    }
    if (failure !== undefined) throw new Error(`The server failed: ${failure}`)
    return value
  }
}

function connect(
  link: Link,
  { now, pageSize }: Parameters<typeof createModel>[0],
): SimulatedServer {
  const call = createCaller(link, now)
  let accounts: readonly AccountOnServer[] = []
  /** The ids that the server gave, for the model to give the same. */
  let ids: string[] = []
  const model = createModel({
    now,
    newId: () => ids.shift() ?? "an id that the server did not give",
    // The model answers what fitted in the page of the server.
    pageSize: Number.POSITIVE_INFINITY,
  })
  const find = (person: string) => accounts.find((one) => one.person === person)

  const change = (name: string, ...given: readonly unknown[]): void => {
    ;({ accounts } = call(name, ...given) as {
      accounts: readonly AccountOnServer[]
    })
  }
  const ask = <T>(name: string, person: string, request: unknown) => {
    const { served, accounts: after } = call(name, person, request) as {
      served: Served<T>
      accounts: readonly AccountOnServer[]
    }
    accounts = after
    return served
  }
  const read = (person: string): readonly AnyRecord[] => {
    const found = find(person)
    if (!found) return []
    const calendars = new Map(
      found.calendars.map(({ calendar }) => [calendar.id, calendar]),
    )
    return found.records
      .filter(({ deleted }) => !deleted)
      .map(({ kind, record, version, fields = {}, calendar }) => ({
        kind,
        record,
        version,
        fields: Object.fromEntries(
          Object.entries(fields).map(([name, { value }]) => [name, value]),
        ),
        ...(kind === "calendar" && {
          calendar: calendars.get(calendar ?? "") ?? null,
        }),
      }))
  }
  const readDeleted = (person: string) =>
    (find(person)?.records ?? [])
      .filter(({ deleted }) => deleted)
      .map(({ kind, record }) => `${kind}/${record}`)
  const getCourse = (person: string) => {
    const account = find(person)?.account
    if (!account) return null
    const { epoch, version: position, restores } = account
    return { epoch, position, restores }
  }
  const checkAccounts = (after: string) => {
    for (const { person } of accounts) {
      const what = `account ${person} after ${after}`
      checkSame(what, model.getCourse(person), getCourse(person))
      checkSame(what, byKey(model.read(person)), byKey(read(person)))
      checkSame(
        `the deletions of ${what}`,
        model.readDeleted(person).toSorted(),
        readDeleted(person).toSorted(),
      )
    }
  }

  call("reset", PAGE.least + PAGE.item * pageSize)
  return {
    sync(person, request) {
      const served = ask<SyncAnswer>("sync", person, request)
      if ("error" in served) {
        checkSame("a refused sync", model.sync(person, request), served)
        return served
      }
      const { answer } = served
      ids = [answer.epoch]
      const changes = request.changes.slice(0, answer.results.length)
      const said = model.sync(
        person,
        answer.restart ? request : { ...request, changes },
      )
      const all = "answer" in said ? said.answer : null
      checkSame(
        "a sync",
        all && answer.more ? getPart(all, answer) : (all ?? said),
        answer,
      )
      checkAccounts("a sync")
      return served
    },
    readAccount(person) {
      const { served } = call("readAccount", person) as {
        served: Served<AccountAnswer>
      }
      checkStatus("the account", model.readAccount(person), served)
      return served
    },
    startAccount(person, request) {
      const served = ask<AccountAnswer>("startAccount", person, request)
      const started = find(person)?.account
      ids = started ? [started.id, started.epoch] : []
      checkStatus("a start", model.startAccount(person, request), served)
      checkAccounts("a start")
      return served
    },
    matchCalendars(person, request) {
      const served = ask<CalendarMatchesAnswer>(
        "matchCalendars",
        person,
        request,
      )
      checkSame(
        "the calendars that match",
        sortMatches(model.matchCalendars(person, request)),
        sortMatches(served),
      )
      return served
    },
    deleteAccount(person) {
      change("deleteAccount", person)
      model.deleteAccount(person)
      checkAccounts("a deletion")
    },
    addCalendar(address, calendar) {
      call("addCalendar", address, calendar)
      model.addCalendar(address, calendar)
    },
    loseCalendars(address) {
      change("loseCalendars", address)
      return model.loseCalendars(address)
    },
    stopCalendars() {
      throw new Error("No script stops a calendar: see `real-devices.test.ts`")
    },
    hasCalendar: (id) => model.hasCalendar(id),
    fill(isFull) {
      call("fill", isFull)
      model.fill(isFull)
    },
    backUp() {
      call("backUp")
      model.backUp()
    },
    restore(back) {
      change("restore", back)
      ids = accounts.map(({ account }) => account.epoch)
      const isRestored = model.restore(back)
      checkAccounts("a restore")
      return isRestored
    },
    forgetChanges() {
      change("forgetChanges")
      model.forgetChanges()
    },
    getCourse,
    read,
    readDeleted,
  }
}

/** What a world needs to run on the real server, or on the model. */
export function getServerOptions(
  options = { isCompared: true },
): Pick<WorldOptions, "createServer"> {
  ;({ isCompared } = options)
  const link = workerData as Link | null
  return link?.port ? { createServer: (given) => connect(link, given) } : {}
}
