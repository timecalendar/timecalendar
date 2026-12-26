import type { Bug } from "./bugs"

// What could go wrong when a text that was brought back loses, and its item is deleted
// before this device knows. Each one is found by a script of `goneWithEventCases.ts`.

const ANSWER = "src/sync/engine/answer.ts"
const OFFERS = "src/sync/engine/offers.ts"

/** The text is on the screen, and the account has it when the screen keeps another one. */
const KEPT =
  "return isIn(here, text) && isIn(keptBack?.get(keyOf(ref)) ?? here, text)"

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
    name: "keptBackShown",
    what: "the text that the account keeps of an item that goes with its event counts as one on the screen, and its line closes",
    research: [],
    patches: [
      [
        ANSWER,
        "closeRestored(draft, (ref) => draft.record(ref)?.fields, {",
        `closeRestored(draft, (ref) => {
    const here = draft.record(ref)?.fields
    return here && (keptBack.get(keyOf(ref)) ?? here)
  }, {`,
      ],
    ],
  },
  {
    name: "keptBackNeverSeen",
    what: "the same text in an item that this device never showed counts as one on the screen",
    research: [],
    patches: [
      [
        OFFERS,
        KEPT,
        `const kept = keptBack?.get(keyOf(ref))
    return isIn(here ?? kept, text) && isIn(kept ?? here, text)`,
      ],
    ],
  },
  {
    name: "keptBackAlone",
    what: "the screen shows another text beside, and the one that goes with its event counts as if it were there",
    research: [],
    patches: [
      [
        OFFERS,
        KEPT,
        "return here !== undefined && isIn(keptBack?.get(keyOf(ref)) ?? here, text)",
      ],
    ],
  },
  {
    name: "keptTextCounts",
    what: "the line of a deleted item has the text of the account, and counts for the one that lost",
    research: [],
    patches: [
      [
        OFFERS,
        "linesOf(ref).some(({ fields }) => isIn(fields, text))",
        "linesOf(ref).length > 0",
      ],
    ],
  },
  {
    name: "olderUnsaid",
    what: "the answer that the account keeps another text comes with the deletion, and nobody reads it",
    research: [],
    patches: [[OFFERS, "isNotTaken(ref, name) ||", ""]],
  },
  {
    name: "olderFieldsUnsaid",
    what: "the account took a part of the item, and nobody reads which texts it did not take",
    research: [],
    patches: [[ANSWER, `answer?.status === "ok" && answer.older`, "false"]],
  },
  {
    name: "takenTextOffered",
    what: "the account took a part of the item, and a text that it took counts as one that lost",
    research: [],
    patches: [
      [
        OFFERS,
        "notTaken?.get(id)?.includes(name)",
        "notTaken?.has(id) === true",
      ],
    ],
  },
  {
    name: "replacedUnsaid",
    what: "the account took the change of a copied phone, and nothing says that the text of this one is replaced",
    research: [],
    patches: [[OFFERS, "if (find(ref)) return true", ""]],
  },
]
