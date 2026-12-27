import type { Bug } from "./bugs"

// What could go wrong when a deletion brings a text while another one typed here waits.
// Each one is found by a script of `bothTextsCases.ts`.

const LINES = "src/sync/engine/earlierOffers.ts"
const IS_UNSEEN = "!isSeenBy(rows, name, discardedVersions?.[name]),"

export const BOTH_TEXTS_BUGS: readonly Bug[] = [
  {
    name: "typedSawHidden",
    what: "a second edit says that it saw a text of the account that the first one hid",
    research: [],
    patches: [
      [
        "src/sync/engine/queueEdit.ts",
        "Math.min(getSeen(position, own), ",
        "Math.min(isRepair ? getSeen(position, own) : position, ",
      ],
    ],
  },
  {
    name: "typedSawLess",
    what: "an edit says that it did not see a value that the screen showed, beside a new item",
    research: [],
    patches: [
      [
        "src/sync/engine/queueEdit.ts",
        "leftOut = isRepair",
        "leftOut = position >= 0",
      ],
    ],
  },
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
    name: "sharedDateNotCounted",
    what: "the sheet of a joining leaves out a changed date that two parts of a series give",
    research: [],
    patches: [
      [
        "src/sync/comparison/families.ts",
        "changed.map(({ event }) => event.id)),",
        "changes.map(({ event }) => event.id)),",
      ],
      [
        "src/sync/comparison/families.ts",
        "series.flatMap(({ changed }) =>",
        "series.flatMap(({ changes }) =>",
      ],
    ],
  },
  {
    name: "addedAsHere",
    what: "the sheet of a joining counts what is added with the series of this device, and not with those of the account",
    research: [],
    patches: [
      [
        "src/sync/comparison/compare.ts",
        "countAdded(added, plan.records.values())",
        "countAdded(added, records)",
      ],
    ],
  },
  {
    name: "otherHidesTyped",
    what: "the text of the account takes the line, and the one typed here is in none",
    research: [],
    patches: [
      [
        "src/sync/engine/offers.ts",
        "held: local && isHeld ? { ...ref, fields: local } : null,",
        "held: local && isHeld && !hasTextBeside(kind, typed, {}) ? { ...ref, fields: local } : null,",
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
        "      item.kind,\n      marker ?? {},\n",
        "      item.kind,\n      {},\n",
      ],
    ],
  },
  {
    name: "clearedHidesText",
    what: "a field cleared here hides a text of the account that this device never received",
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
    name: "clearOpensLine",
    what: "a text cleared here opens a line of its own, with an old title that was replaced",
    research: [],
    patches: [
      [
        LINES,
        '  getTexts({ kind, record: "", fields: own }).some(\n    ([name]) =>',
        "  textsOf(kind).some(\n    (name) => name in own &&",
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
  {
    name: "emptyTaskOffered",
    what: "a full download offers a new task that has no text",
    research: [],
    patches: [
      [
        "src/sync/comparison/deletions.ts",
        "if (!discarded && getTexts(item).length === 0) continue",
        "",
      ],
    ],
  },
  {
    name: "downloadLosesNote",
    what: "after a full download, the line of a deleted event has lost its note",
    research: [],
    patches: [
      [
        "src/sync/comparison/deletions.ts",
        "    ...replacing,\n  }",
        "    ...replacing,\n    ...(marker?.discarded?.['description'] && { description: null }),\n  }",
      ],
    ],
  },
  {
    name: "arrivedNotShown",
    what: "another device changes the first place of an event, and the screen keeps that one",
    research: [],
    patches: [
      [
        "src/sync/engine/answer.ts",
        "    fields: withoutFieldsOf(later, fields),\n",
        `    fields: {
      ...withoutFieldsOf(later, fields),
      ...(draft.record(ref)?.fields.location === "Gymnase" && {
        location: "Gymnase",
      }),
    },\n`,
      ],
    ],
  },
  {
    name: "eventNotGivenBack",
    what: "after a restore, a device drops the event that the account lacks",
    research: [],
    patches: [
      [
        "src/sync/comparison/compare.ts",
        "  })\n  sendMissing(plan, account)\n",
        `  })
  sendMissing(plan, account)
  if (isRestored)
    for (const [key, { kind }] of [...plan.records]) {
      const isKnown = account.live.has(key) || account.deleted.has(key)
      if (kind !== "personalEvent" || isKnown) continue
      plan.rows.delete(key)
      plan.records.delete(key)
    }\n`,
      ],
    ],
  },
  {
    name: "newColorLost",
    what: "the account does not keep the colour of a new calendar",
    research: [],
    patches: [
      [
        "test/sync/simulator/server.ts",
        "([name]) => !isRefused(name)),",
        '([name]) => !isRefused(name) && (present || name !== "color")),',
      ],
    ],
  },
  {
    name: "deletionNotWaiting",
    what: "a sign-out says nothing of a deletion that never reached the account",
    research: [],
    patches: [
      [
        "src/sync/engine/client.ts",
        "    queue.map((row) => ({ ...row, accepted: null })),\n",
        "    queue.filter(({ action }) => action !== 'delete'),\n",
      ],
      [
        "src/sync/engine/client.ts",
        "  const gone = isInNoAccount ? [] : deletions\n",
        "  const gone: typeof deletions = []\n",
      ],
    ],
  },
]
