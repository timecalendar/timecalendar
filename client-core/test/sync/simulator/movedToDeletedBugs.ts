import type { Bug } from "./bugs"

// What could go wrong with a task that goes to an event already deleted, or leaves one.
// Each one is found by a script of `movedToDeletedCases.ts` or `movedAwayCases.ts`.

const SERVER = "test/sync/simulator/server.ts"
const OFFERS = "src/sync/engine/offers.ts"
const IS_DELETED_TOO = `!isLive(event) && "owner" in winning)`

export const MOVED_TO_DELETED_BUGS: readonly Bug[] = [
  {
    name: "movedToDeleted",
    what: "a move to a deleted event keeps its task live",
    research: [],
    patches: [[SERVER, IS_DELETED_TOO, "false)"]],
  },
  {
    name: "waitingMoveDropped",
    what: "the deletion of an event takes away a task whose move to it did not leave yet",
    research: [],
    patches: [
      [OFFERS, "(rows.some(isMove) && !isRefused)", "(false && !isRefused)"],
    ],
  },
  {
    name: "acceptedMoveWaits",
    what: "an event goes without a task that the account took there, because its move is still in the queue",
    research: [],
    patches: [
      [
        OFFERS,
        "const rows = draft.rowsOf(task).filter(isOnlyHere)\n    const isRefused",
        "const rows = draft.rowsOf(task)\n    const isRefused",
      ],
    ],
  },
  {
    name: "goneFromElsewhere",
    what: "the deletion of an event takes away a task that the account has on another one",
    research: [],
    patches: [
      [
        OFFERS,
        '(coming !== undefined && !isEvent.has(getOwnerEvent(coming) ?? "")) ||',
        "false ||",
      ],
    ],
  },
  {
    name: "losingMove",
    what: "a move to a deleted event deletes its task, also when a newer move wins",
    research: [],
    patches: [[SERVER, IS_DELETED_TOO, `!isLive(event) && "owner" in valid)`]],
  },
  {
    name: "moveNotOffered",
    what: "a move to a deleted event deletes its task, and the other devices do not hear its text",
    research: [],
    patches: [
      [
        SERVER,
        "deletedAt: this.#now, discarded })",
        "deletedAt: this.#now, discarded: null })",
      ],
    ],
  },
  {
    name: "movedAfterDeletion",
    what: "a task deleted with its event is live again when a device moves it later",
    research: [],
    patches: [
      [
        SERVER,
        "        deletedAt: this.#now,\n        ...(discarded && hasUnseen",
        "        deletedAt: this.#now,\n        ...({ kept: item?.fields } as object),\n        ...(discarded && hasUnseen",
      ],
      [
        SERVER,
        "    if (present && !isLive(present))\n      return {\n        outcome: present.mergedInto",
        `    const kept = (present as { kept?: Record<string, Field> })?.kept
    if (kept && "owner" in (change.set ?? {})) {
      this.#store({ kind, record, version: ++this.#account.version, fields: kept })
      return this.#set(change, kind)
    }
    if (present && !isLive(present))
      return {
        outcome: present.mergedInto`,
      ],
    ],
  },
]
