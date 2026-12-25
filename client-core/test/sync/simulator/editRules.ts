import type {
  AnyChange,
  Edit,
  QueueEdit,
  QueueRow,
  SyncAnswer,
  SyncRequest,
} from "../../../src/sync/contract"
import { Violation } from "./judge"
import type { EditsOfAccount } from "./server"

// Which edit an account keeps of two, by their times alone. An edit is followed from the
// moment when a device makes it: what its row or its request says of it later is not
// believed. Two equal texts are two edits, and one does not excuse the other.

/** One field, as a device wrote it. */
type Own = {
  /** On the clock of the device. Null when nobody typed it. */
  readonly at: number | null
  /** The last version of this field that the device had read or written. */
  readonly seen: number
  /** The creation that waited then. The edit saw it too, and does not replace it. */
  readonly creation: string | null
  /** A restore gives other versions. */
  readonly epoch: string
}

/** The account keeps the first one that it receives. */
const WRITTEN_ONCE: ReadonlySet<string> = new Set(["class", "date"])

const fail = (message: string): never => {
  throw new Violation("EDIT", message)
}
const waits = ({ accepted }: QueueRow) => accepted === null

export class EditRules {
  readonly #owns = new Map<string, Own>()
  /** The changes that an account answered. It forgets them after 180 days. */
  readonly #answered = new Set<string>()

  /** The edit that this change says. Sent again, it has another id, and lists the ones before. */
  #find(
    { id, replaces = [] }: Pick<AnyChange, "id" | "replaces">,
    field: string,
  ): Own | undefined {
    const last = [...replaces, id].findLast((one) =>
      this.#owns.has(`${one}.${field}`),
    )
    return last === undefined ? undefined : this.#owns.get(`${last}.${field}`)
  }

  /**
   * An app saves this edit. `rows` wait or were accepted before it, and `added` is what
   * its engine makes of it.
   */
  wrote(
    edit: Edit,
    context: Pick<
      Parameters<QueueEdit>[1],
      "memory" | "rows" | "records" | "now"
    >,
    added: ReturnType<QueueEdit>,
  ): void {
    const { memory, rows, records } = context
    // A calendar can be merged into another one, and its edits with it.
    if (!memory || edit.do === "delete" || edit.kind === "calendar") return
    // The creation of an item that is here goes again with the time that it had. When the
    // device lost the item, nobody sees that creation any more: all is typed now.
    const isHere = records.some(
      ({ kind, record }) => kind === edit.kind && record === edit.record,
    )
    const isNew =
      edit.do === "create" &&
      !(isHere && rows.some((row) => row.action === "create" && waits(row)))
    for (const one of added) {
      if (one.do !== "queue" || (one.row.action === "create" && !isNew))
        continue
      for (const field of one.row.fields) {
        const own =
          field in edit.fields &&
          this.#read(edit, field, { ...context, memory }, one.row.replaces)
        if (own) this.#owns.set(`${one.row.id}.${field}`, own)
      }
    }
  }

  /**
   * What is typed is typed now. What the device writes by itself has no time, unless it
   * takes the place of an edit that waits: that one was typed, and the account never heard
   * of it. What waits may also hide a newer value of the account. So may a creation that was
   * accepted without this field, until its page comes.
   */
  #read(
    { isRepair }: Extract<Edit, { do: "create" | "change" }>,
    field: string,
    {
      memory: { position, epoch },
      rows,
      now,
    }: Pick<Parameters<QueueEdit>[1], "rows" | "now"> & {
      memory: NonNullable<Parameters<QueueEdit>[1]["memory"]>
    },
    replaces: readonly string[],
  ): Own | null {
    const about = rows.filter(
      ({ action, fields }) => action !== "delete" && fields.includes(field),
    )
    const written = Math.max(0, ...about.map(({ accepted }) => accepted ?? 0))
    const waiting = about.filter(waits)
    const creation = waiting.find(({ action }) => action === "create")
    const beside =
      creation && !replaces.includes(creation.id) ? creation.id : null
    if (!isRepair)
      return {
        at: Date.parse(now),
        seen: Math.max(position, written),
        creation: beside,
        epoch,
      }
    const leftOut = rows.filter(
      ({ action, accepted, fields }) =>
        action === "create" &&
        accepted !== null &&
        accepted > position &&
        !fields.includes(field),
    )
    const owns = waiting.map((row) => this.#find(row, field))
    const hiding = [...owns, ...leftOut.map((row) => this.#find(row, field))]
    if (hiding.includes(undefined)) return null
    const hidden = Math.min(position, ...hiding.map((own) => own?.seen ?? 0))
    const typed = owns.findLast(
      (own, index) => waiting[index] !== creation && own?.at != null,
    )
    return {
      at: typed?.at ?? null,
      seen: Math.max(hidden, written),
      creation: beside ?? owns.find((own) => own?.creation)?.creation ?? null,
      epoch,
    }
  }

  /**
   * Whether the account can still say what this device wrote before the edit. It forgot,
   * or the creation went again under another id: nobody but the device knows then.
   */
  #isRemembered(
    { creation }: Own,
    replaces: readonly string[],
    changes: readonly AnyChange[],
    { known }: EditsOfAccount,
  ): boolean {
    const isThere =
      creation === null ||
      changes.some(({ id }) => id === creation) ||
      Boolean(known.get(creation)?.wrote)
    return (
      isThere &&
      replaces.every((id) => known.has(id) || !this.#answered.has(id))
    )
  }

  /**
   * One request. An edit wins over what its device had seen, and over what was typed
   * earlier. What nobody typed wins over nothing else. The account keeps the time of the
   * edit that wins, because the next one is compared with it.
   */
  served(
    { epoch, sentAt, changes }: SyncRequest<AnyChange>,
    { results }: Pick<SyncAnswer, "results">,
    before: EditsOfAccount,
    after: EditsOfAccount,
    now: number,
  ): void {
    if (epoch !== before.epoch || epoch !== after.epoch) return
    const delay = now - Date.parse(sentAt)
    /** Whether an edit of this request is there at the end, and the time in the account. */
    const expected = new Map<string, { isTaken: boolean; typed: number }>()
    const unknown = new Set<string>()
    for (const { id, kind, record, set = {}, replaces = [] } of changes) {
      const result = results.find((one) => one.id === id)
      const refused = result && "refused" in result ? result.refused : []
      for (const field of Object.keys(set)) {
        const what = `${kind}/${record}.${field}`
        const own = this.#find({ id, replaces }, field)
        // The first answer counts, and a refused value is not in the account.
        const isApplied =
          (result?.status === "ok" || result?.status === "older") &&
          !before.known.has(id) &&
          !refused?.some((one) => one.field === null || one.field === field)
        if (
          own?.epoch !== epoch ||
          !isApplied ||
          WRITTEN_ONCE.has(field) ||
          !this.#isRemembered(own, replaces, changes, before)
        ) {
          unknown.add(what)
          continue
        }
        const there = before.fields.get(what)
        const { isTaken, typed } = expected.get(what) ?? {
          isTaken: false,
          typed: there?.typed ?? -1,
        }
        // Its device may have heard since that these were accepted, or not at all.
        const earlier = [...replaces, own.creation].map((one) => {
          const wrote = before.known.get(one ?? "")?.wrote
          const isSame = wrote?.kind === kind && wrote.record === record
          return (isSame && wrote.versions[field]) || 0
        })
        const isSeen =
          isTaken || !there || there.version <= Math.max(own.seen, ...earlier)
        const at = own.at === null ? 0 : Math.min(now, own.at + delay)
        if (isSeen || (own.at !== null && typed <= at))
          expected.set(what, { isTaken: true, typed: Math.max(at, typed + 1) })
        else expected.set(what, { isTaken, typed })
      }
    }
    for (const { id } of results) this.#answered.add(id)
    for (const [what, { isTaken, typed }] of expected) {
      const there = before.fields.get(what)
      const then = after.fields.get(what)
      // Deleted by a later change of this request.
      if (unknown.has(what) || !then) continue
      const isChanged = then.version !== there?.version
      if (isChanged && !isTaken)
        fail(`${what} was typed in the account, and lost to an earlier edit`)
      if (!isChanged && isTaken)
        fail(`${what} was typed later than in the account, which keeps its own`)
      if (then.typed !== typed)
        fail(`${what} is in the account with a time that is not of its edit`)
    }
  }
}
