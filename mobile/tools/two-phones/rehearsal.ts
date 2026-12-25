import { onlineManager } from "@tanstack/react-query"

import {
  calendarControllerFindCalendarByToken,
  calendarSyncV1ControllerSyncCalendarsWithStatuses,
} from "@/api/generated/calendars/calendars"
import { type StudentEdit, syncStorage, writeStudentEdits } from "@/db"
import {
  addAgain,
  fromCalendarForPublic,
  readUserCalendars,
} from "@/features/calendar-sources/data/user-calendars"
import { commitSync } from "@/features/calendar/data/sync"
import { readRefreshAnswer } from "@/features/calendar/data/sync/refresh-answer"
import type { AppUnderTest } from "@/test-support/account-phone"

import {
  closeForGood,
  type Phone,
  phoneOf,
  read,
  sendLink,
  signInAs,
  until,
} from "./phones"
import { readServer } from "./server-copy"

type Records = Record<string, Record<string, unknown>>
type Name = "A" | "B"

const print = (line: string) => process.stdout.write(`${line}\n`)

/** The fields where a student writes words. */
const TEXTS = ["name", "title", "note", "location", "description", "text"]
const textsIn = (fields: object) =>
  Object.entries(fields).flatMap(([field, value]) =>
    TEXTS.includes(field) && typeof value === "string" ? [value] : [],
  )

const inOrder = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(inOrder)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([name, one]) => [name, inOrder(one)]),
        )
      : value

/** The items that are not the same on both sides, by name. Nothing when they are equal. */
function differences(one: Records, other: Records): string {
  const keys = new Set([...Object.keys(one), ...Object.keys(other)])
  const different = [...keys].filter(
    (key) =>
      JSON.stringify(inOrder(one[key])) !== JSON.stringify(inOrder(other[key])),
  )
  return different.length === 0
    ? "nothing"
    : different
        .map((key) => key.split("/")[0]!)
        .sort()
        .join(", ")
}

/**
 * [Add again] on the page of a calendar that the server no longer has. The refresh that
 * the app does at its start marks it first.
 */
export async function addCalendarAgain(name: string, address: string) {
  const held = readUserCalendars()
  const tokens = held.map(({ token }) => token)
  const answer = readRefreshAnswer(
    await calendarSyncV1ControllerSyncCalendarsWithStatuses({ tokens }),
    new Map(held.map(({ id, token }) => [token, id])),
  )
  await commitSync([], { ...answer, received: new Set() })
  const missing = readUserCalendars().find((one) => one.name === name)
  if (!missing?.subscriptionId || !missing.unavailableSince)
    throw new Error(`The phone does not say that ${name} is missing`)
  const token = await sendLink(name, address)
  const again = await calendarControllerFindCalendarByToken(token)
  await addAgain(missing.subscriptionId, fromCalendarForPublic(again))
}

export const EVERYWHERE = "on A, on B, on the server"
export const NOWHERE = "nowhere"

/** One student with two phones, and every text typed on them. */
export type Student = {
  /** Opens the app of this phone, lets the student type, and syncs until nothing waits. */
  readonly open: (phone: Name, what?: () => unknown) => Promise<void>
  /** The same in airplane mode: the edits wait on the phone. */
  readonly openOffline: (phone: Name, what: () => unknown) => Promise<void>
  /** Every text typed is judged at the end, without a list to keep. */
  readonly type: (...edits: StudentEdit[]) => void
  readonly look: () => Promise<Look>
}

export type Look = {
  /** What the account screen of each phone says. */
  readonly status: Record<Name, string>
  readonly refused: Record<Name, readonly string[]>
  readonly records: Record<Name | "server", Records>
  readonly differences: {
    readonly phones: string
    readonly A: string
    readonly B: string
  }
  /** Where a text is, in words. */
  readonly find: (text: string) => string
  readonly typed: readonly string[]
}

/** `fill`: what phone A holds when it joins. Phone B starts empty. */
export async function startStudent(
  fill: (type: Student["type"]) => unknown,
): Promise<Student> {
  const { email, subject } = signInAs()
  const typed = new Set<string>()
  const type: Student["type"] = (...edits) => {
    for (const edit of edits)
      if ("fields" in edit)
        for (const text of textsIn(edit.fields)) typed.add(text)
    writeStudentEdits(edits)
  }
  const phones: Record<Name, Phone> = {
    A: await phoneOf(email, () => fill(type)),
    B: await phoneOf(email, () => undefined),
  }

  const settle = async ({ account }: AppUnderTest) => {
    await until("nothing waits any more", async () => {
      const { state } = await account.client.syncNow()
      const { queue } = await syncStorage.read([])
      return (
        ["upToDate", "itemsRefused"].includes(state.status) &&
        queue.every(({ refused }) => refused.length > 0)
      )
    })
  }

  return {
    type,
    open: (name, what) =>
      phones[name].use(async (app) => {
        await what?.()
        await settle(app)
        await closeForGood(app)
      }),
    openOffline: async (name, what) => {
      onlineManager.setOnline(false)
      try {
        await phones[name].use(async (app) => {
          await what()
          await closeForGood(app)
        })
      } finally {
        onlineManager.setOnline(true)
      }
    },
    look: async () => {
      const status = { A: "", B: "" }
      const refused: Record<Name, string[]> = { A: [], B: [] }
      const offered: Record<Name, string[]> = { A: [], B: [] }
      const records: Look["records"] = { A: {}, B: {}, server: {} }
      for (const name of ["A", "B"] as const)
        await phones[name].use(async (app) => {
          const { client } = app.account
          await settle(app)
          status[name] = client.getState().status
          records[name] = await read()
          refused[name] = (await client.listRefused()).map(
            (item) =>
              `${item.name} (${item.refused.map(({ reason }) => reason).join(", ")})`,
          )
          offered[name] = (await client.listOffers())
            .filter(({ closed }) => !closed)
            .flatMap(({ fields, tasks }) => [
              ...textsIn(fields),
              ...tasks.flatMap((task) => textsIn(task.fields)),
            ])
          await closeForGood(app)
        })
      records.server = readServer(subject)
      const holds = (side: Records, text: string) =>
        Object.values(side).some((fields) => textsIn(fields).includes(text))
      return {
        status,
        refused,
        records,
        differences: {
          phones: differences(records.A, records.B),
          A: differences(records.A, records.server),
          B: differences(records.B, records.server),
        },
        typed: [...typed],
        find: (text) =>
          [
            ...(holds(records.A, text) ? ["on A"] : []),
            ...(holds(records.B, text) ? ["on B"] : []),
            ...(holds(records.server, text) ? ["on the server"] : []),
            ...(offered.A.includes(text) ? ["offered back on A"] : []),
            ...(offered.B.includes(text) ? ["offered back on B"] : []),
          ].join(", ") || NOWHERE,
      }
    },
  }
}

/** Says each step, compares what was expected with what was found, and counts. */
export function createReport(title: string) {
  let checks = 0
  let different = 0
  const start = performance.now()
  const seconds = () => `${Math.round((performance.now() - start) / 1000)} s`
  print(`\n=== ${title} ===`)

  const check = (
    what: string,
    expected: string,
    found: string,
    /** Why that is right, or which decision accepts it. */
    why?: string,
  ) => {
    checks += 1
    if (expected !== found) different += 1
    const reason = why ? `  [${why}]` : ""
    print(
      expected === found
        ? `  ok  ${what} | expected and found: ${found || "none"}${reason}`
        : `  RED ${what}\n        expected: ${expected || "none"}${reason}\n        found:    ${found || "none"}`,
    )
  }

  return {
    step: (text: string) => print(`- [${seconds()}] ${text}`),
    check,
    /**
     * Each text that a student typed must be everywhere, or have a line in `others`.
     * [where it is expected, why that is not a loss, or which decision accepts it].
     */
    checkTexts: (
      { typed, find }: Look,
      others: Record<string, readonly [expected: string, why: string]> = {},
    ) => {
      for (const text of typed) {
        const [expected, why] = others[text] ?? [EVERYWHERE]
        check(`text "${text}"`, expected, find(text), why)
      }
    },
    checkSame: (look: Look) => {
      check(
        "differs between phone A and phone B",
        "nothing",
        look.differences.phones,
      )
      check(
        "differs between phone A and the server",
        "nothing",
        look.differences.A,
      )
      check(
        "differs between phone B and the server",
        "nothing",
        look.differences.B,
      )
    },
    end: () => {
      print(
        `=== ${different === 0 ? "GREEN" : "RED"}: ${checks} checks, ${different} different, ${seconds()} ===\n`,
      )
      if (different > 0)
        throw new Error(`${different} of ${checks} checks are different`)
    },
  }
}
