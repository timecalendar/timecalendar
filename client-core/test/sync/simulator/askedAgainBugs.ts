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
    patches: [[EARLIER, "    .filter(({ restored }) => !restored)\n", ""]],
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
    name: "waitsForTheSecondOnly",
    what: "a text was brought back twice, and its line goes before the account has answered about the first item",
    research: [],
    patches: [
      [
        OFFERS,
        "isAwaited(items, sending) ||\n  [...getTextKeys(items)].some((text) => alone.has(text))",
        "isAwaited(items, sending)",
      ],
    ],
  },
  {
    name: "losesTheFirstOfTwo",
    what: "a text was brought back twice, and nobody sees that the first item lost it",
    research: [],
    patches: [[OFFERS, "lostAlone.has(getTextKey(item.kind, text)) ||", ""]],
  },
  {
    name: "lostUnsaid",
    what: "a text that was brought back loses, and it is offered nowhere",
    research: [],
    patches: [
      [
        OFFERS,
        "const lost = items.filter(isLost)",
        "const lost: LocalRecord[] = []",
      ],
    ],
  },
  {
    name: "lostWhereAnotherShowsIt",
    what: "a text loses, and another item with the same text hides the loss",
    research: [],
    patches: [
      [
        OFFERS,
        "!refs.some((ref) => isKept(ref, text)) &&",
        "![...refs, ...records].some((ref) => isKept(ref, text)) &&",
      ],
    ],
  },
  {
    name: "waitsForAllTexts",
    what: "a text was brought back twice, and its line waits for the first item only while that one shows all of its texts",
    research: [],
    patches: [
      [
        OFFERS,
        "[...getTextKeys(items)].some((text) => alone.has(text))",
        "[...getTextKeys(items)].every((text) => alone.has(text))",
      ],
    ],
  },
  {
    name: "firstOfTwoAlwaysLost",
    what: "a text was brought back twice, and the first item counts as one that lost it while it still shows it",
    research: [],
    patches: [
      [
        OFFERS,
        "!isKept(one, text) && hasLost(one, text)",
        "hasLost(one, text)",
      ],
    ],
  },
  {
    name: "opensForEveryItem",
    what: "a text loses in an item that has a line, and the line of another item with it opens too",
    research: [],
    patches: [
      [OFFERS, "waiting.filter((one) => !withLine.has(keyOf(one)))", "waiting"],
    ],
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
