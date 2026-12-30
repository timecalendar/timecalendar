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
  {
    name: "lostOntoWhatWaits",
    what: "a text that lost goes into the line of the same text that waits for another item",
    research: [],
    patches: [
      [
        OFFERS,
        "record: getFreeId(item, offers, isTaken)",
        "record: getEarlierId(item)",
      ],
    ],
  },
  {
    name: "lostWhereItIsBack",
    what: "a text that lost goes into a line whose item is back already, which closes it",
    research: [],
    patches: [
      [OFFERS, "getFreeId(item, offers, isTaken)", "getFreeId(item, offers)"],
    ],
  },
  {
    name: "openOntoWhatWaits",
    what: "an open line that moves takes the place of the one of the same text that waits",
    research: [],
    patches: [
      [
        EARLIER,
        "const record = isShut(present)",
        "const record = !present.restored",
      ],
    ],
  },
  {
    name: "takesWhatWaits",
    what: "the text of an item is thrown away again, and the line of the same text that waits goes",
    research: [],
    patches: [
      [
        EARLIER,
        "return candidates.filter(({ restored }) => !restored)",
        "return candidates",
      ],
    ],
  },
  {
    name: "waitsSoWasRead",
    what: "a line that waits, which no list shows, says that the student could read its text",
    research: [],
    patches: [
      [OFFERS, "of offers.filter(({ restored }) => !restored))", "of offers)"],
      [
        OFFERS,
        "closed: offer.closed }",
        "closed: offer.closed && !offer.restored }",
      ],
    ],
  },
  {
    name: "lostWithOldDate",
    what: "a text loses, and the open line that says it already keeps its old date",
    research: [],
    patches: [[EARLIER, "isNew || isAsked || isLost", "isNew || isAsked"]],
  },
  {
    name: "closesOpenWhenBesideExists",
    what: "an open line closes when the item of another line with the same text is back",
    research: [],
    patches: [
      [
        OFFERS,
        "getItemRefs([offer]).every((ref) => find(ref) !== undefined)",
        "items.every((one) => find(restoredRef(one)) ?? find(besideRef(one)))",
      ],
    ],
  },
]
