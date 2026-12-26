import {
  type AnyChange,
  type SyncNetwork,
  SYNC_FORMAT,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import {
  createSyncClient,
  queueEdit,
} from "@timecalendar/client-core/sync/engine"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"
import { expect } from "vitest"
import { createModel } from "../../../../../client-core/test/sync/simulator/server"
import type { WorkspaceBackend } from "../../calendar/store/workspaceBackend"
import {
  type WorkspaceWork,
  writeWorkspace,
} from "../../calendar/store/workspaceWriter"
import { openAccountDatabase } from "../store/accountDatabase"
import { createAccountStore } from "../store/accountStore"

const { person } = IDENTITIES.google

function read<T>(given: { answer: T } | { error: string }) {
  if ("error" in given) throw new Error(`The server says ${given.error}`)
  return { status: "ok", answer: given.answer } as const
}

const byRecord = (a: { record: string }, b: { record: string }) =>
  a.record < b.record ? -1 : 1

/** An account in memory, and the browsers of its student. */
export function openServer() {
  let now = Date.parse("2027-01-10T08:00:00Z")
  const model = createModel({
    now: () => now,
    newId: () => crypto.randomUUID(),
    pageSize: 50,
  })
  const sent: AnyChange[] = []
  let isAnswerLost = false
  const network: SyncNetwork = {
    sync: (request) => {
      sent.push(...request.changes)
      const answer = read(model.sync(person, request))
      return Promise.resolve(
        isAnswerLost ? ({ status: "none", isOffline: true } as const) : answer,
      )
    },
    readAccount: () => Promise.resolve(read(model.readAccount(person))),
    startAccount: (request) =>
      Promise.resolve(read(model.startAccount(person, request))),
    matchCalendars: (request) =>
      Promise.resolve(read(model.matchCalendars(person, request))),
  }
  const clock = () => new Date(now).toISOString()

  /** Another browser of this student, with its own database. */
  async function openBrowser() {
    const fail = () => {
      throw new Error("Not expected")
    }
    const database = `test-${crypto.randomUUID()}`
    const store = createAccountStore(
      await openAccountDatabase(database, fail, fail),
      { keeps: "device", queueEdit, now: clock },
    )
    await store.begin(new Map())
    const client = createSyncClient({
      storage: store.storage,
      network,
      platform: {
        now: () => now,
        newId: () => crypto.randomUUID(),
        random: () => 0.5,
      },
      server: "https://api.example.org",
      whenDeleted: "removeData",
      format: SYNC_FORMAT,
      compare,
    })
    await client.start()
    let step = await client.beginJoin(IDENTITIES.google)
    if (step.step === "ask") step = await client.answerJoin("add")
    expect(step.step).toBe("done")
    await client.syncNow()
    const screen: WorkspaceBackend = {
      ...store.workspace,
      account: { leavesNoTrace: false, check: () => {} },
    }
    const later = <T>(work: () => T) => {
      now += 60_000
      return work()
    }
    const readFields = async () =>
      (await store.storage.read("all")).records.map(({ record, fields }) => ({
        record,
        fields,
      }))
    return {
      client,
      storage: store.storage,
      /** A minute later than all before, and sent at the next turn only. */
      write: <R>(work: WorkspaceWork<R>) =>
        later(() => writeWorkspace(screen, work)),
      /** For the screens of this browser: each of their edits is a minute later too. */
      workspace: {
        ...screen,
        transaction: (work) => later(() => screen.transaction(work)),
      } satisfies WorkspaceBackend,
      readFields,
    }
  }
  type Browser = Awaited<ReturnType<typeof openBrowser>>
  return {
    openBrowser,
    sent,
    /** The account takes what waits there, and the browser does not hear of it. */
    loseAnswer: async (browser: Browser) => {
      isAnswerLost = true
      await browser.client.syncNow()
      isAnswerLost = false
    },
    /** What each one shows in the end, which is what the account has. */
    settle: async (browsers: readonly Browser[]) => {
      for (const browser of browsers) await browser.client.syncNow()
      const shown = model
        .read(person)
        .map(({ record, fields }) => ({ record, fields }))
        .toSorted(byRecord)
      for (const browser of browsers)
        expect((await browser.readFields()).toSorted(byRecord)).toEqual(shown)
      return shown
    },
  }
}
