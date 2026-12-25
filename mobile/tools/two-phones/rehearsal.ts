import { onlineManager } from "@tanstack/react-query"

import {
  calendarControllerFindCalendarByToken,
  calendarSyncV1ControllerSyncCalendarsWithStatuses,
} from "@/api/generated/calendars/calendars"
import { type StudentEdit, syncStorage, writeStudentEdits } from "@/db"
import {
  addAgain,
  fromCalendarForPublic,
  nameToShare,
  readUserCalendars,
  upsert,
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
import { readLinks, readServer } from "./server-copy"

/** Items by `kind/id`, each with all its fields. */
export type Items = Record<string, Record<string, unknown>>
type Name = "A" | "B"
type Side = Name | "server"
const SIDES = ["A", "B", "server"] as const
const say = (side: Side) => (side === "server" ? "on the server" : `on ${side}`)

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
/** An absent field is not an emptied one. */
const toText = (value: unknown) =>
  value === undefined ? "absent" : JSON.stringify(inOrder(value))

/** An edit says it in the words of the phone, and `read` in those of the account. */
const EXAMS: Record<string, string> = { forced: "yes", dismissed: "no" }

/** The items after these edits, with every field. */
export function after(items: Items, ...edits: readonly StudentEdit[]): Items {
  const result = { ...items }
  for (const edit of edits) {
    const key = `${edit.kind}/${edit.record}`
    if (edit.do === "delete") delete result[key]
    else {
      const { exam, ...fields }: Record<string, unknown> = edit.fields
      result[key] = {
        ...result[key],
        ...fields,
        ...(exam !== undefined && { exam: exam && EXAMS[String(exam)] }),
      }
    }
  }
  return result
}

/**
 * [Add a calendar] of a student who is signed in: the name typed is their own, and the
 * server has another one, which everybody reads. Returns the subscription.
 */
export async function importOwnCalendar(
  ownName: string,
  sharedName: string,
  address: string,
): Promise<string> {
  const token = await sendLink(sharedName, address)
  await upsert(
    fromCalendarForPublic(await calendarControllerFindCalendarByToken(token)),
    ownName,
  )
  return readUserCalendars().find((one) => one.token === token)!.subscriptionId!
}

/**
 * [Add again] on the page of a calendar that the server no longer has. The refresh that
 * the app does at its start marks it first. Returns the new link.
 */
export async function addCalendarAgain(
  subscription: string,
  address: string,
): Promise<string> {
  const held = readUserCalendars()
  const tokens = held.map(({ token }) => token)
  const answer = readRefreshAnswer(
    await calendarSyncV1ControllerSyncCalendarsWithStatuses({ tokens }),
    new Map(held.map(({ id, token }) => [token, id])),
  )
  await commitSync([], { ...answer, received: new Set() })
  const missing = readUserCalendars().find(
    (one) => one.subscriptionId === subscription,
  )
  if (!missing?.unavailableSince)
    throw new Error("The phone does not say that the calendar is missing")
  const token = await sendLink((await nameToShare(subscription))!, address)
  const again = await calendarControllerFindCalendarByToken(token)
  await addAgain(subscription, fromCalendarForPublic(again))
  return token
}

export const EVERYWHERE = "on A, on B, on the server"
export const NOWHERE = "nowhere"

/** One student with two phones, and every text typed on them. */
export type Student = {
  /**
   * Opens the app of this phone, lets the student type, and syncs until nothing waits.
   * Then the server must hold what was typed. `refused`: the names of the items that the
   * account does not take, and no other.
   */
  readonly open: (
    phone: Name,
    what?: () => unknown,
    refused?: readonly string[],
  ) => Promise<void>
  /** The same in airplane mode: the edits must wait on the phone. */
  readonly openOffline: (phone: Name, what: () => unknown) => Promise<void>
  /** Every text typed is judged at the end, without a list to keep. */
  readonly type: (...edits: StudentEdit[]) => void
  /** Without opening a phone. */
  readonly onServer: () => { items: Items; links: Record<string, string> }
  readonly look: () => Promise<Look>
}

export type Look = {
  /** What the account screen of each phone says. */
  readonly status: Record<Name, string>
  readonly items: Record<Side, Items>
  /** The link of each calendar, by subscription. */
  readonly links: Record<Side, Record<string, string>>
  /** Where a text is, in words. */
  readonly find: (text: string) => string
  readonly typed: readonly string[]
}

/** `fill`: what phone A holds when it joins. Phone B starts empty. */
export async function startStudent(
  { check }: Pick<Report, "check">,
  fill: (type: Student["type"]) => unknown,
): Promise<Student> {
  const { email, subject } = signInAs()
  const typed = new Set<string>()
  /** Since the app was opened. */
  let edits: StudentEdit[] = []
  const type: Student["type"] = (...more) => {
    for (const edit of more)
      if ("fields" in edit)
        for (const text of textsIn(edit.fields)) typed.add(text)
    const { records } = writeStudentEdits(more)
    if (records.some(({ outcome }) => outcome !== "saved"))
      throw new Error(`The phone did not save: ${JSON.stringify(records)}`)
    edits.push(...more)
  }

  const onServer = () => ({
    items: readServer(subject),
    links: readLinks(subject),
  })
  const checkReceived = (name: Name) => {
    if (edits.length === 0) return
    const { items: server } = onServer()
    const wanted = after({}, ...edits)
    const lacking = [
      ...Object.entries(wanted).flatMap(([key, fields]) =>
        Object.entries(fields)
          .filter(
            ([field, value]) => toText(server[key]?.[field]) !== toText(value),
          )
          .map(([field]) => `${key} ${field}`),
      ),
      ...edits
        .filter((edit) => edit.do === "delete")
        .map((edit) => `${edit.kind}/${edit.record}`)
        .filter((key) => key in server),
    ]
    check(
      `the server has what was just typed on ${name}, ${edits.length} edits`,
      "all",
      lacking.length === 0 ? "all" : `not ${lacking.join(", ")}`,
    )
  }
  const checkWaiting = async (name: Name) => {
    const { queue } = await syncStorage.read([])
    const waiting = new Set(
      queue
        .filter(({ accepted, refused }) => !accepted && refused.length === 0)
        .flatMap(({ kind, record, action, fields }) =>
          action === "delete"
            ? [`${kind}/${record} deleted`]
            : fields.map((field) => `${kind}/${record} ${field}`),
        ),
    )
    const lacking = edits
      .flatMap((edit) =>
        edit.do === "delete"
          ? [`${edit.kind}/${edit.record} deleted`]
          : Object.keys(edit.fields).map(
              (field) => `${edit.kind}/${edit.record} ${field}`,
            ),
      )
      .filter((one) => !waiting.has(one))
    check(
      `what was typed in airplane mode waits on ${name}, ${edits.length} edits`,
      "all",
      lacking.length === 0 ? "all" : `not ${lacking.join(", ")}`,
    )
  }

  /** Until nothing waits. Returns the names of what the account refused. */
  const settle = async ({ account }: AppUnderTest) => {
    await until("nothing waits any more", async () => {
      const { state } = await account.client.syncNow()
      const { queue } = await syncStorage.read([])
      return (
        ["upToDate", "itemsRefused"].includes(state.status) &&
        queue.every(({ refused }) => refused.length > 0)
      )
    })
    return (await account.client.listRefused()).map(
      (item) =>
        `${item.name} (${item.refused.map(({ reason }) => reason).join(", ")})`,
    )
  }

  const phones: Record<Name, Phone> = {
    A: await phoneOf(email, () => fill(type)),
    B: await phoneOf(email, () => undefined),
  }
  checkReceived("A")

  return {
    type,
    open: (name, what, refused = []) =>
      phones[name].use(async (app) => {
        edits = []
        await what?.()
        const found = (await settle(app)).join(", ")
        if (found !== "" || refused.length > 0)
          check(`refused on ${name}`, refused.join(", "), found)
        checkReceived(name)
        await closeForGood(app)
      }),
    openOffline: async (name, what) => {
      onlineManager.setOnline(false)
      try {
        await phones[name].use(async (app) => {
          edits = []
          await what()
          await checkWaiting(name)
          await closeForGood(app)
        })
      } finally {
        onlineManager.setOnline(true)
      }
    },
    onServer,
    look: async () => {
      const status = { A: "", B: "" }
      const offered: Record<Name, string[]> = { A: [], B: [] }
      const items: Look["items"] = { A: {}, B: {}, server: {} }
      const links: Look["links"] = { A: {}, B: {}, server: {} }
      for (const name of ["A", "B"] as const)
        await phones[name].use(async (app) => {
          const { client } = app.account
          await settle(app)
          status[name] = client.getState().status
          items[name] = await read()
          links[name] = Object.fromEntries(
            readUserCalendars().map((one) => [one.subscriptionId, one.token]),
          )
          offered[name] = (await client.listOffers())
            .filter(({ closed }) => !closed)
            .flatMap(({ fields, tasks }) => [
              ...textsIn(fields),
              ...tasks.flatMap((task) => textsIn(task.fields)),
            ])
          await closeForGood(app)
        })
      ;({ items: items.server, links: links.server } = onServer())
      const holds = (side: Items, text: string) =>
        Object.values(side).some((fields) => textsIn(fields).includes(text))
      return {
        status,
        items,
        links,
        typed: [...typed],
        find: (text) =>
          [
            ...SIDES.filter((side) => holds(items[side], text)).map(say),
            ...(offered.A.includes(text) ? ["offered back on A"] : []),
            ...(offered.B.includes(text) ? ["offered back on B"] : []),
          ].join(", ") || NOWHERE,
      }
    },
  }
}

export type Report = ReturnType<typeof createReport>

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
     * Each side holds these items and no other, each with these fields and no other.
     * `onA`: when phone A differs from the rest.
     */
    checkItems: ({ items }: Look, expected: Items, onA: Items = expected) => {
      const wanted: Record<Side, Items> = {
        A: onA,
        B: expected,
        server: expected,
      }
      const keys = new Set(
        SIDES.flatMap((side) => [
          ...Object.keys(wanted[side]),
          ...Object.keys(items[side]),
        ]),
      )
      for (const key of keys) {
        const wrong = SIDES.flatMap((side) => {
          const [want, have] = [wanted[side][key], items[side][key]]
          if (!want || !have)
            return want === have
              ? []
              : [`${want ? "missing" : "one too many"} ${say(side)}`]
          // The app chooses the position of a task. It must be the same everywhere.
          const all =
            "text" in want
              ? { ...want, position: items.server[key]?.position ?? "one" }
              : want
          return [...new Set([...Object.keys(all), ...Object.keys(have)])]
            .filter((field) => toText(all[field]) !== toText(have[field]))
            .map(
              (field) =>
                `${field} ${say(side)}: ${toText(have[field])}, not ${toText(all[field])}`,
            )
        })
        const fields = expected[key] ?? onA[key]
        const isApart = toText(onA[key]) !== toText(expected[key])
        const right = [
          ...(fields ? [Object.keys(fields).join(", ")] : []),
          isApart ? "not the same on A" : "the same everywhere",
        ].join(", ")
        const [name] = textsIn(
          fields ?? items.server[key] ?? items.A[key] ?? items.B[key] ?? {},
        )
        check(
          `item ${key.split("/")[0]}${name ? ` [${name}]` : ""}`,
          right,
          wrong.join("; ") || right,
        )
      }
    },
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
      const unused = Object.keys(others).filter((text) => !typed.includes(text))
      if (unused.length > 0)
        check("texts expected and never typed", "", unused.join(", "))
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
