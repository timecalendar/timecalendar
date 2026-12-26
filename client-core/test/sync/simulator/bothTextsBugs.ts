import type { Bug } from "./bugs"

// What could go wrong when a deletion brings a text while another one typed here waits.
// Each one is found by a script of `bothTextsCases.ts`.

const LINES = "src/sync/engine/earlierOffers.ts"
const IS_UNSEEN = "!isSeenBy(rows, name, discardedVersions?.[name]),"

export const BOTH_TEXTS_BUGS: readonly Bug[] = [
  {
    name: "typedHidesOther",
    what: "a text typed here always takes the place of the one of the account",
    research: [],
    patches: [[LINES, IS_UNSEEN, `false && ${IS_UNSEEN}`]],
  },
  {
    name: "bothAlways",
    what: "the text that the student had replaced here is offered again",
    research: [],
    patches: [[LINES, IS_UNSEEN, "discardedVersions !== null,"]],
  },
  {
    name: "otherHidesTyped",
    what: "the text of the account takes the line, and the one typed here is in none",
    research: [],
    patches: [
      [
        "src/sync/engine/offers.ts",
        "held: local && isHeld ? { ...ref, fields: local } : null,",
        "held: local && isHeld && !Object.keys(typed).some(isMissed) ? { ...ref, fields: local } : null,",
      ],
    ],
  },
  {
    name: "typedHidesDownload",
    what: "after a full download, a text typed here hides the one of the account",
    research: [],
    patches: [
      [
        "src/sync/comparison/deletions.ts",
        "item.kind, marker ?? {})",
        "item.kind, {})",
      ],
    ],
  },
  {
    name: "clearedHidesText",
    what: "after a full download, a field cleared here hides the text of the account",
    research: [],
    patches: [
      [
        LINES,
        "      name in typed &&\n",
        "      (typed[name] ?? null) !== null &&\n",
      ],
    ],
  },
  {
    name: "allTypedBeside",
    what: "one text that was not received takes all that was typed out of the line of the item",
    research: [],
    patches: [
      [
        LINES,
        "Object.entries(typed).filter(([name]) => !names.has(name)),",
        "Object.entries(typed).filter(() => names.size === 0),",
      ],
    ],
  },
]
