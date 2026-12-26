import type { Bug } from "./bugs"

// What could go wrong with a task that goes to an event already deleted. Each one is
// found by a script of `movedToDeletedCases.ts`.

const SERVER = "test/sync/simulator/server.ts"
const IS_DELETED_TOO = `!isLive(event) && "owner" in winning)`

export const MOVED_TO_DELETED_BUGS: readonly Bug[] = [
  {
    name: "movedToDeleted",
    what: "a move to a deleted event keeps its task live",
    research: [],
    patches: [[SERVER, IS_DELETED_TOO, "false)"]],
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
]
