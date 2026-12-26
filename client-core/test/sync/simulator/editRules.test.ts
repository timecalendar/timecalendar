import { describe, expect, it } from "vitest"
import type {
  AnyChange,
  ChangeResult,
  Edit,
  QueueEdit,
  QueueRow,
  SyncRequest,
} from "../../../src/sync/contract"
import { EditRules } from "./editRules"
import { Violation } from "./judge"
import type { EditsOfAccount } from "./server"

// The scripts show that this rule finds the planted bugs. Here, what it refuses and
// accepts, one request at a time.

const item = { kind: "personalEvent", record: "event" } as const
const what = "personalEvent/event.title"
const minute = (n: number) => Date.UTC(2027, 0, 4, 8, n)
const clock = (n: number) => new Date(minute(n)).toISOString()

type Title = { readonly version: number; readonly typed: number }
type Account = Partial<EditsOfAccount> & { readonly title?: Title }
const accountOf = ({ title, ...rest }: Account): EditsOfAccount => ({
  epoch: "one",
  fields: new Map(title ? [[what, title]] : []),
  known: new Map(),
  ...rest,
})
const wrote = (version: number) => ({
  result: { id: "", status: "ok", version } as const,
  wrote: { ...item, version, versions: { title: version } },
})

/** The student changes the title, or as said here. */
type By = {
  readonly isCreation?: true
  readonly isRepair?: true
  /** The device lost the item. */
  readonly isLost?: true
  /** Up to where the device had read the account. */
  readonly position?: number
}

/** A device that had read version 5 of the account. */
function device() {
  const rules = new EditRules()
  let rows: readonly QueueRow[] = []
  /** The title is written at this minute, by the student or by the device. */
  const writes = (
    id: string,
    at: number,
    { isCreation, isRepair, isLost, position = 5 }: By = {},
  ) => {
    const records = rows.length > 0 && !isLost ? [item] : []
    const replaced = rows.filter(
      ({ action, accepted }) =>
        accepted === null && (isCreation || action !== "create"),
    )
    const row: QueueRow = {
      ...item,
      id,
      action: isCreation ? "create" : "set",
      fields: ["title"],
      at: null,
      seen: 0,
      replaces: replaced.flatMap((one) => [...one.replaces, one.id]),
      accepted: null,
      refused: [],
    }
    const edit = {
      ...item,
      do: isCreation ? "create" : "change",
      fields: { title: id },
      ...(isRepair && { isRepair }),
    } as Edit
    const memory = { epoch: "one", position }
    const context = { memory, rows, records, now: clock(at) }
    rules.wrote(edit, context as unknown as Parameters<QueueEdit>[1], [
      { do: "queue", row },
    ])
    rows = [...rows.filter((one) => !replaced.includes(one)), row]
  }
  /** The engine makes this row, and no app saves an edit. */
  const makes = (id: string, action: "create" | "set" = "create") => {
    const nothing = { at: null, seen: 0, replaces: [], refused: [] }
    const row = { ...item, id, action, fields: ["title"], accepted: null }
    rows = [...rows, { ...row, ...nothing }]
  }
  /** All that waits is sent at minute 30, and the account goes from one to the other. */
  const sends =
    (
      before: Account,
      after: Account,
      results: readonly Partial<ChangeResult>[] = rows.map(() => ({
        status: "ok",
      })),
    ) =>
    () => {
      const changes = rows.map(({ id, replaces, at, seen }) => ({
        ...item,
        id,
        replaces,
        at,
        seen,
        set: { title: id },
      }))
      const request = { epoch: "one", sentAt: clock(30), changes }
      rules.served(
        request as unknown as SyncRequest<AnyChange>,
        {
          results: changes.map(
            ({ id }, index) => ({ ...results[index], id }) as ChangeResult,
          ),
        },
        accountOf(before),
        accountOf(after),
        minute(30),
      )
    }
  /** Without the title, the account kept the one that it had. */
  const accepted = (id: string, version: number, fields = ["title"]) => {
    rows = rows.map((row) =>
      row.id === id ? { ...row, accepted: version, fields } : row,
    )
  }
  /** What was accepted is not sent again. */
  const forgets = () => {
    rows = rows.filter((row) => row.accepted === null)
  }
  return { writes, makes, sends, accepted, forgets }
}
const breaks = (test: () => void) => {
  expect(test).toThrow(Violation)
}
const byRepair = { isRepair: true } as const
/** Typed on another device, and not read by this one. */
const at = (n: number, version = 6) => ({ version, typed: minute(n) })

describe("the edit that an account keeps of two", () => {
  it("is the one that was typed last", () => {
    const { writes, sends } = device()
    writes("mine", 10)
    const [earlier, later] = [{ title: at(9) }, { title: at(11) }]
    sends(earlier, { title: at(10, 7) })()
    breaks(sends(earlier, earlier))
    sends(later, later)()
    breaks(sends(later, { title: at(12, 7) }))
  })

  it("is the one of the device that had seen the other", () => {
    const { writes, sends } = device()
    writes("mine", 10)
    const seen = { title: at(20, 5) }
    sends(seen, { title: { version: 6, typed: minute(20) + 1 } })()
    breaks(sends(seen, seen))
  })

  it("is not the one that nobody typed, unless its device had seen the other", () => {
    const { writes, sends } = device()
    writes("mine", 10, byRepair)
    const unseen = { title: at(1) }
    sends(unseen, unseen)()
    breaks(sends(unseen, { title: { version: 7, typed: minute(1) + 1 } }))
    const seen = { title: at(1, 5) }
    sends(seen, { title: { version: 6, typed: minute(1) + 1 } })()
    breaks(sends(seen, seen))
  })
})

describe("what a device writes in place of an edit that waits", () => {
  it("has the time of that edit, however often it is replaced", () => {
    const { writes, sends } = device()
    writes("typed", 10)
    writes("followed", 15, byRepair)
    writes("again", 20, byRepair)
    const earlier = { title: at(9) }
    sends(earlier, { title: at(10, 7) })()
    breaks(sends(earlier, earlier))
    const later = { title: at(12) }
    sends(later, later)()
    breaks(sends(later, { title: at(15, 7) }))
  })

  // The next edit would be compared with nothing, and always win.
  it("gives that time to the account, also when nothing else was typed", () => {
    const { writes, sends } = device()
    writes("typed", 10)
    writes("followed", 15, byRepair)
    const seen = { title: { version: 5, typed: 0 } }
    sends(seen, { title: at(10, 6) })()
    breaks(sends(seen, { title: { version: 6, typed: 1 } }))
    breaks(sends(seen, { title: at(15, 6) }))
  })

  it("saw no more than the edit that hid the account", () => {
    const { writes, sends } = device()
    writes("first", 10, byRepair)
    writes("second", 15, byRepair)
    const unseen = { title: at(1) }
    sends(unseen, unseen)()
    breaks(sends(unseen, { title: { version: 7, typed: minute(1) + 1 } }))
  })
})

describe("an edit and the creation of its item", () => {
  const created = (by: By = {}) => {
    const one = device()
    one.writes("created", 10, { ...by, isCreation: true })
    one.writes("then", 15, byRepair)
    return one
  }

  it("are two edits of one request, and the second one stays", () => {
    const { sends } = created(byRepair)
    sends({}, { title: { version: 7, typed: 1 } })()
    breaks(sends({}, { title: { version: 6, typed: 0 } }))
  })

  it("do not share a time: the edit replaces nothing that waits", () => {
    const { sends } = created()
    sends({}, { title: { version: 7, typed: minute(10) + 1 } })()
    breaks(sends({}, { title: at(15, 7) }))
  })

  it("may go apart: the edit saw the creation that was accepted since", () => {
    const { sends, accepted, forgets } = created()
    accepted("created", 6)
    forgets()
    const before = { title: at(10), known: new Map([["created", wrote(6)]]) }
    sends(before, { title: { version: 7, typed: minute(10) + 1 } })()
    breaks(sends(before, before))
  })
})

describe("an item that another device brought back too, or changed meanwhile", () => {
  const typedElsewhere = { title: at(12, 7) }
  const isReplaced = { title: at(15, 8) }

  it("keeps what was typed there when its creation goes again with a repair", () => {
    const { writes, sends } = device()
    writes("created", 10, { ...byRepair, isCreation: true })
    writes("then", 15, byRepair)
    const known = new Map([["created", wrote(6)]])
    sends({ ...typedElsewhere, known }, typedElsewhere)()
    breaks(sends({ ...typedElsewhere, known }, isReplaced))
  })

  it("keeps what was typed there when the item was brought back here, and repaired", () => {
    const { writes, makes, sends } = device()
    makes("back")
    writes("then", 15, byRepair)
    sends(typedElsewhere, typedElsewhere)()
    breaks(sends(typedElsewhere, isReplaced))
    sends({}, { title: { version: 7, typed: 1 } })()
    breaks(sends({}, { title: at(15, 7) }))
  })

  it("takes the repair that follows a creation of this device that goes again", () => {
    const { makes, sends } = device()
    makes("back")
    makes("then", "set")
    const title = { version: 6, typed: 0 }
    const before = { title, known: new Map([["back", wrote(6)]]) }
    sends(before, { title: { version: 7, typed: 1 } })()
    breaks(sends(before, before))
  })
})

describe("a creation that was accepted without its title", () => {
  /** It came while the creation waited. */
  const seenAt5 = { title: at(1, 5) }
  const isReplaced = { title: { version: 8, typed: minute(1) + 1 } }
  const leftOut = (version: number) => {
    const one = device()
    one.writes("created", 10, { ...byRepair, isCreation: true, position: 4 })
    one.accepted("created", version, [])
    one.writes("then", 15, byRepair)
    one.forgets()
    return one
  }

  it("hides the title of the account until its page comes", () => {
    const { sends } = leftOut(6)
    sends(seenAt5, seenAt5)()
    breaks(sends(seenAt5, isReplaced))
  })

  it("hides nothing once its page came", () => {
    const { sends } = leftOut(5)
    sends(seenAt5, isReplaced)()
    breaks(sends(seenAt5, seenAt5))
  })
})

describe("a creation that waits, and the same item added again", () => {
  const addedAgain = (by: By = {}) => {
    const one = device()
    one.writes("first", 10, { isCreation: true })
    one.writes("again", 20, { ...by, isCreation: true })
    return one
  }
  const between = { title: at(15) }

  it("is typed now when the device had lost the item", () => {
    const { sends } = addedAgain({ isLost: true })
    sends({}, { title: at(20, 1) })()
    breaks(sends({}, { title: at(10, 1) }))
    sends(between, { title: at(20, 7) })()
    breaks(sends(between, between))
  })

  it("goes again with its own time when the item is here", () => {
    const { sends } = addedAgain()
    sends({}, { title: at(10, 1) })()
    breaks(sends({}, { title: at(20, 1) }))
    sends(between, between)()
    breaks(sends(between, { title: at(20, 7) }))
  })
})

describe("what the rule says nothing of", () => {
  const present = { title: at(9) }

  it.each<{ name: string; results: readonly Partial<ChangeResult>[] }>([
    { name: "without an answer", results: [] },
    { name: "gone", results: [{ status: "gone" }] },
    {
      name: "refused",
      results: [
        { status: "refused", refused: [{ field: "title", reason: "invalid" }] },
      ],
    },
  ])("an edit $name", ({ results }) => {
    const { writes, sends } = device()
    writes("mine", 10)
    sends(present, present, results)()
  })

  it("an edit that the account knows already, or that another one made", () => {
    const { writes, sends } = device()
    writes("mine", 10)
    const known = { ...present, known: new Map([["mine", wrote(4)]]) }
    sends(known, known)()
    sends(present, { ...present, epoch: "two" })()
    sends({ ...present, epoch: "two" }, { ...present, epoch: "two" })()
  })

  it("an item that is gone at the end of the request", () => {
    const { writes, sends } = device()
    writes("mine", 10)
    sends(present, {})()
  })
})
