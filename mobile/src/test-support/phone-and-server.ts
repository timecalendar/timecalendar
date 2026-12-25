import {
  type AnyChange,
  type AnyRecord,
  type Fields,
  PHONE_SYNC_FORMAT,
  type SyncClient,
  type SyncNetwork,
} from "@timecalendar/client-core/sync"
import { compare } from "@timecalendar/client-core/sync/comparison"
import { createSyncClient } from "@timecalendar/client-core/sync/engine"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { syncStorage, writeStudentEdits } from "@/db"

// eslint-disable-next-line no-restricted-imports -- a file of the tests of client-core, which its package does not export
import { createModel } from "../../../client-core/test/sync/simulator/server"

// One phone with its real writers and the real engine, the model of the server, and
// another device that types in the same account.

const MINUTE = 60 * 1000
const FIRST = Date.parse("2027-01-10T08:00:00Z")
export const time = {
  startsAt: "2027-01-11T08:00:00Z",
  endsAt: "2027-01-11T10:00:00Z",
}
/** The event of these tests. */
export const ref = { kind: "personalEvent", record: "event-1" } as const

function read<T>(given: { answer: T } | { error: string }): T {
  if ("error" in given) throw new Error(`The server says ${given.error}`)
  return given.answer
}

/** One phone, and two persons who each can have an account. */
export async function openPhone() {
  let now = FIRST
  let person = IDENTITIES.google.person
  let whileHeld: (() => void) | undefined
  const sent: AnyChange[] = []
  const model = createModel({
    now: () => now,
    newId: () => crypto.randomUUID(),
    pageSize: 500,
  })
  const network: SyncNetwork = {
    sync: async (request) => {
      const answer = read(model.sync(person, request))
      sent.push(...request.changes)
      const work = whileHeld
      whileHeld = undefined
      work?.()
      return { status: "ok", answer }
    },
    readAccount: async () => ({
      status: "ok",
      answer: read(model.readAccount(person)),
    }),
    startAccount: async (request) => ({
      status: "ok",
      answer: read(model.startAccount(person, request)),
    }),
    matchCalendars: async () => ({ status: "ok", answer: { matches: [] } }),
  }
  const client: SyncClient = createSyncClient({
    storage: syncStorage,
    network,
    platform: {
      now: () => now,
      newId: () => crypto.randomUUID(),
      random: () => 0.5,
    },
    server: "https://api.example.org",
    whenDeleted: "keepData",
    format: PHONE_SYNC_FORMAT,
    compare,
  })
  await client.start()

  const wait = () => {
    now += MINUTE
  }
  const signIn = async (
    as = IDENTITIES.google.person,
    choice: "add" | "doNotAdd" = "add",
  ) => {
    wait()
    person = as
    let step = await client.beginJoin({ ...IDENTITIES.google, person })
    if (step.step === "ask") step = await client.answerJoin(choice)
    if (step.step !== "done") throw new Error(JSON.stringify(step))
    await client.syncNow()
  }
  const steps = {
    signIn,
    signInAsOther: () => signIn("other-person"),
    signOut: async () => {
      wait()
      await client.signOut("keep")
    },
  }
  return {
    ...steps,
    /** What the sheet of this person shows. They change their mind. */
    readSheet: async (as: string) => {
      wait()
      person = as
      const step = await client.beginJoin({ ...IDENTITIES.google, person })
      if (step.step !== "ask") throw new Error(JSON.stringify(step))
      await client.cancelJoin()
      return step.sheet
    },
    /** Signs in, and does this while the first answer of the account is held. */
    signInWhile: async (work: () => void, as?: string) => {
      whileHeld = work
      await signIn(as)
      expect(whileHeld).toBeUndefined()
    },
    edit: (...edits: Parameters<typeof writeStudentEdits>[0]) => {
      wait()
      return writeStudentEdits(edits, { now: new Date(now) })
    },
    /** `isRepair`: the other device writes it by itself, so it has no time. */
    changeElsewhere: (
      what: { set: Fields } | { delete: true },
      item: { kind: string; record: string } = ref,
      isRepair = false,
    ) => {
      wait()
      const { epoch, position } = model.getCourse(person)!
      const account = read(model.readAccount(person)).account!.id
      const at = new Date(now).toISOString()
      const change = {
        ...item,
        id: crypto.randomUUID(),
        seen: position,
        at: isRepair ? null : at,
        ...what,
      }
      const request = { account, epoch, position, sentAt: at, format: 1 }
      read(model.sync(person, { ...request, changes: [change] }))
    },
    /** What a list of items shows, with 1 for the id of before the deletion. */
    describe: (
      records: readonly Pick<AnyRecord, "kind" | "record" | "fields">[],
    ) =>
      records
        .map(({ kind, record, fields = {} }) => {
          const { title, location, text } = fields
          return [
            kind === "task" ? "task" : "event",
            /^(?:event|task)-\d$/u.test(record) ? "1" : "new",
            ...[title, location, text].filter((one) => one != null),
          ].join(" ")
        })
        .sort(),
    readAccount: () => model.read(person),
    /** Every change that arrived from the phone, in order. */
    sent,
    backUp: () => model.backUp(),
    restore: () => expect(model.restore(0)).toBe(true),
    /** Puts back what the phone had before it joined, now without an account. */
    putBackCopy: async () => {
      wait()
      const { revision } = await syncStorage.read([])
      let step = await client.putBack(revision)
      if (step.step === "ask") step = await client.putBack(step.list.revision)
      expect(step.step).toBe("done")
      expect((await syncStorage.read([])).memory).toBeNull()
    },
    client,
  }
}
