import { describe, expect, it } from "vitest"
import {
  isKnownKind,
  KINDS,
  type AnyChange,
  type AnyRecord,
  type LocalRecord,
  type QueueRow,
  type SyncAnswer,
  type SyncOperation,
  type SyncRequest,
} from "../../../src/sync/contract"
import { getNotInAccount } from "../../../src/sync/contract"
import { EXAMPLES } from "../examples"
import { createDevice, MEMORY, page } from "./device"

// Every message that T50 wrote, given to a device that is where its request says.
// The simulated server gives these same answers: see simulator/server.test.ts.

type Message = {
  name: string
  request: SyncRequest<AnyChange>
  answer: SyncAnswer
}

const MESSAGES: Message[] = EXAMPLES.flatMap((example) =>
  example.route === "POST /v1/sync" && example.is !== "answer"
    ? [
        {
          name: example.name,
          request: example.request as SyncRequest<AnyChange>,
          answer: example.answer as SyncAnswer,
        },
      ]
    : [],
)
const EDITS = MESSAGES.filter(({ request }) => request.epoch !== null)

const nameOf = ({ kind, record }: { kind: string; record: string }) =>
  `${kind} ${record}`

/** The row that a device had when it sent this change. */
function toRow(change: AnyChange): QueueRow {
  const { id, kind, record, at, seen, replaces = [], set = {} } = change
  const required: readonly string[] = isKnownKind(kind)
    ? KINDS[kind].required
    : []
  const isWhole = seen === 0 && required.every((name) => name in set)
  // Only the creation of a calendar has its link.
  const isCreation = kind === "calendar" ? change.link !== undefined : isWhole
  return {
    id,
    kind,
    record,
    at,
    seen,
    replaces,
    action: change.delete ? "delete" : isCreation ? "create" : "set",
    // The time of a deletion "with its event" is the one of the move that it replaced.
    fields: change.withEvent ? ["owner"] : (change.tasks ?? Object.keys(set)),
    accepted: null,
    refused: [],
  }
}

/** What the device shows: the values it sends, in the items they are about. */
function toRecords(changes: readonly AnyChange[]): LocalRecord[] {
  const records = new Map<string, LocalRecord>()
  for (const { kind, record, set, link } of changes) {
    if (!set) continue
    const present = records.get(nameOf({ kind, record }))
    records.set(nameOf({ kind, record }), {
      ...present,
      kind,
      record,
      fields: { ...present?.fields, ...set },
      ...(link !== undefined && {
        calendar: {
          id: "60000000-0000-4000-8000-000000000001",
          token: link,
          name: "L3 Info",
          schoolName: null,
          lastUpdatedAt: "2026-10-04T09:00:00Z",
          createdAt: "2026-09-01T09:00:00Z",
        },
      }),
    })
  }
  return [...records.values()]
}

/** The edits of a new item go right behind its creation. */
function toOrder(changes: readonly AnyChange[]): AnyChange[] {
  const editsOf = (creation: AnyChange) =>
    changes.filter(
      (one) => nameOf(one) === nameOf(creation) && toRow(one).action === "set",
    )
  const creations = changes.filter((one) => toRow(one).action === "create")
  const isBehind = new Set(creations.flatMap(editsOf))
  return changes
    .filter((one) => !isBehind.has(one))
    .flatMap((one) =>
      creations.includes(one) ? [one, ...editsOf(one)] : [one],
    )
}

/**
 * What this version sends of them: a change it does not know waits for the
 * update, and the value is the one that the screen shows last.
 */
function toSendable(changes: readonly AnyChange[]): AnyChange[] {
  const shown = new Map(
    toRecords(changes).map((one) => [nameOf(one), one.fields]),
  )
  return toOrder(changes)
    .filter(
      ({ kind, set = {} }) =>
        isKnownKind(kind) &&
        Object.keys(set).every((name) =>
          KINDS[kind].fields.some((one) => one === name),
        ),
    )
    .map((change) => {
      if (!change.set) return change
      const names = Object.keys(change.set)
      const fields = shown.get(nameOf(change)) ?? {}
      return {
        ...change,
        set: Object.fromEntries(
          names.map((name) => [name, fields[name] ?? null]),
        ),
      }
    })
}

async function play({ request, answer }: Message) {
  const { account, epoch, position, changes } = request
  const stored: SyncOperation[] = [
    {
      do: "remember",
      memory: { ...MEMORY, account, epoch: epoch ?? "", position },
    },
    ...toRecords(changes).map((one) => ({ do: "put", ...one }) as const),
    ...changes.map((change) => ({ do: "queue", row: toRow(change) }) as const),
  ]
  const device = await createDevice(stored)
  device.answer(answer)
  // Nothing is written before the last page, which brings nothing more here.
  if (answer.more && answer.results.length === 0)
    device.answer(page({ epoch: answer.epoch, position: answer.position }))
  const run = await device.client.syncNow()
  return { ...device, run, after: await device.read() }
}

const isLive = (record: AnyRecord) => record.deleted !== true

describe("the messages of the contract, on a device", () => {
  it.each(EDITS)("sends: $name", async (message) => {
    const { requests } = await play(message)
    expect(requests[0]?.changes).toEqual(toSendable(message.request.changes))
    expect(requests[0]).toMatchObject({
      account: message.request.account,
      epoch: message.request.epoch,
      position: message.request.position,
    })
  })

  it.each(EDITS.filter(({ answer }) => !answer.restart))(
    "receives: $name",
    async ({ request, answer }) => {
      const { after, requests } = await play({ name: "", request, answer })
      const { queue, records, memory, offers } = after
      expect(memory?.position).toBe(answer.position)

      const here = new Map(records.map((one) => [nameOf(one), one]))
      const waiting = getNotInAccount(queue)
      const isPending = new Set(
        [...waiting.waiting, ...waiting.refused].map(nameOf),
      )
      for (const record of answer.records) {
        const local = here.get(nameOf(record))
        if (!isLive(record)) {
          expect(local).toBeUndefined()
          continue
        }
        const own = new Set(
          queue
            .filter((one) => nameOf(one) === nameOf(record))
            .flatMap(({ fields }) => fields),
        )
        for (const [name, value] of Object.entries(record.fields ?? {}))
          if (!own.has(name)) expect(local?.fields[name]).toEqual(value)
        if (!isPending.has(nameOf(record)))
          expect(local?.fields).toMatchObject(record.fields ?? {})
      }

      // Each text thrown away elsewhere can be read, or was restored already. The
      // device that sent its own text to a deleted item offers that one: it holds it
      // (table of D02), and the other devices offer the one of the account. It offers
      // both when it had never received the one of the account.
      const offered = JSON.stringify([offers, records])
      for (const deletion of answer.records) {
        const { discarded = {}, discardedVersions = {} } = deletion
        for (const name of ["title", "text"]) {
          const texts = new Set([discarded[name]].filter(Boolean))
          for (const change of request.changes) {
            const typed = change.set?.[name]
            if (nameOf(change) !== nameOf(deletion) || change.at === null)
              continue
            if (texts.size === 0 || typed === undefined) continue
            if (change.seen >= (discardedVersions[name] ?? Infinity))
              texts.clear()
            texts.add(typed)
          }
          for (const text of texts)
            expect(offered).toContain(JSON.stringify(text))
        }
      }

      // What was answered is never sent again under the same id.
      const again = new Set(
        requests.slice(1).flatMap(({ changes }) => changes.map(({ id }) => id)),
      )
      for (const { id } of answer.results) expect(again).not.toContain(id)
    },
  )

  it.each(EDITS.filter(({ answer }) => answer.restart))(
    "starts again: $name",
    async (message) => {
      const { requests, after } = await play(message)
      const { epoch } = message.answer
      expect(requests[1]).toMatchObject({ epoch, position: 0, changes: [] })
      // The data and the memory of before wait for the comparison.
      expect(after.memory?.position).toBe(message.request.position)
      expect(after.queue).toHaveLength(message.request.changes.length)
    },
  )

  it("covers every message of the route", () => {
    expect(EDITS.length).toBeGreaterThan(45)
    expect(
      MESSAGES.filter(({ request }) => request.epoch === null).map(
        ({ name }) => name,
      ),
    ).toMatchInlineSnapshot(`
      [
        "first download",
        "several pages, the first",
      ]
    `)
  })
})
