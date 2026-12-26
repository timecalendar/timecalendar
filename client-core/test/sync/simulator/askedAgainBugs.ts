import type { Bug } from "./bugs"

// What could go wrong when a deletion comes for a line that waits for the account. Each
// one is found by a script of `askedAgainCases.ts`.

const EARLIER = "src/sync/engine/earlierOffers.ts"
const OFFERS = "src/sync/engine/offers.ts"

export const ASKED_AGAIN_BUGS: readonly Bug[] = [
  {
    name: "closesWhatWasAsked",
    what: "a line that waits for the account counts as closed by the student, when a deletion adds to it",
    research: [],
    patches: [
      [EARLIER, "isNew || isAsked || isLost", "isNew || isLost"],
      [EARLIER, "olds.every(isShut)", "olds.every(({ closed }) => closed)"],
    ],
  },
  {
    name: "movesWhatWasAskedClosed",
    what: "a line that waits for the account counts as closed by the student, when another text takes its place",
    research: [],
    patches: [[EARLIER, "closed: isShut(present),", ""]],
  },
  {
    name: "waitsForOneOfTwo",
    what: "two lines that wait for the account become one, which waits for one of the two items only",
    research: [],
    patches: [
      [EARLIER, ": getFreeId(present, offers)", ": getEarlierId(present)"],
    ],
  },
  {
    name: "opensWhatWasClosed",
    what: "a line that waits for the account moves, and opens the one with the same text that the student closed",
    research: [],
    patches: [
      [
        EARLIER,
        "const isClosed = present.closed && closed",
        "const isClosed = isShut(present) && closed",
      ],
    ],
  },
  {
    name: "typedAsWhatWaits",
    what: "a text typed here again has no line, because a line with the same text waits for another item",
    research: [],
    patches: [
      [
        EARLIER,
        "const record = getFreeId(item, others)",
        "const record = getEarlierId(item)",
      ],
    ],
  },
  {
    name: "opensWithOldDate",
    what: "a line that was asked for opens again with its old date, and does not have 30 new days",
    research: [],
    patches: [[EARLIER, "isNew || isAsked || isLost", "isNew || isLost"]],
  },
]
