import type { Bug } from "./bugs"

// What could go wrong when a text that was brought back loses, and its item is deleted
// before this device knows. Each one is found by a script of `goneWithEventCases.ts`.

const ANSWER = "src/sync/engine/answer.ts"
const OFFERS = "src/sync/engine/offers.ts"

export const GONE_WITH_EVENT_BUGS: readonly Bug[] = [
  {
    name: "keptBackUnsaid",
    what: "the account keeps another text of an item that goes with its event, and nothing says that this one lost",
    research: [],
    patches: [
      [
        ANSWER,
        ".filter((record) => isEventDeletedHere(draft.queue, record))",
        ".filter(() => false)",
      ],
    ],
  },
  {
    name: "keptTextCounts",
    what: "the line of a deleted item has the text of the account, and counts for the one that lost",
    research: [],
    patches: [[OFFERS, "isReplaced(ref, name, value)", "false"]],
  },
  {
    name: "deletedIsReplaced",
    what: "a text that another device read and deleted counts as one that lost",
    research: [],
    patches: [
      [
        OFFERS,
        `(linesOf(ref).length > 0 || isNotTaken(ref, name)) &&
    !linesOf(ref)`,
        "!linesOf(ref)",
      ],
    ],
  },
  {
    name: "waitingOfferedTwice",
    what: "a text that waits has a line from the deletion, and one more because it lost",
    research: [],
    patches: [
      [
        OFFERS,
        ` &&
    !isJustOffered.has(getTextKey(ref.kind, [name, value]))`,
        "",
      ],
    ],
  },
  {
    name: "olderUnsaid",
    what: "the answer that the account keeps another text comes with the deletion, and nobody reads it",
    research: [],
    patches: [
      [
        OFFERS,
        "(linesOf(ref).length > 0 || isNotTaken(ref, name))",
        "linesOf(ref).length > 0",
      ],
    ],
  },
]
