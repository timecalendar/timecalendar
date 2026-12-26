import type { Bug } from "./bugs"

// What could go wrong with a task that a student deletes only because its event goes.
// Each one is found by the scripts of `withEventCases.ts`.

const SERVER = "test/sync/simulator/server.ts"
const REQUEST = "src/sync/engine/request.ts"
const ANSWER = "src/sync/engine/answer.ts"
const OFFERS = "src/sync/engine/offers.ts"
const QUEUE_EDIT = "src/sync/engine/queueEdit.ts"

export const WITH_EVENT_BUGS: readonly Bug[] = [
  {
    name: "goneFlagNotSent",
    what: "a device deletes a task with its event, and does not say that it is why",
    research: [],
    patches: [
      [
        REQUEST,
        'fields.includes("owner") && { withEvent',
        "false && { withEvent",
      ],
    ],
  },
  {
    name: "goneFlagIgnored",
    what: "the server deletes a task that goes with its event, also when it was moved later",
    research: [],
    patches: [[SERVER, "if (change.withEvent && ", "if (false && "]],
  },
  {
    name: "goneFlagNow",
    what: "that deletion has the time at which the event was deleted, and not that of the move",
    research: [],
    patches: [[QUEUE_EDIT, "        ...(move && { at: move.at }),\n", ""]],
  },
  {
    name: "goneFlagStaysEqual",
    what: "a task that goes with its event stays, also when the two moves have the same time",
    research: [],
    patches: [
      [
        SERVER,
        '      if (this.#isOlder(change, present, "owner", typed))',
        '      if (this.#isOlder(change, present, "owner", typed - 1))',
      ],
    ],
  },
  {
    name: "goneFlagWins",
    what: "the server keeps a task that goes with its event, also when it was moved earlier",
    research: [],
    patches: [
      [
        SERVER,
        'if (this.#isOlder(change, present, "owner", typed))',
        "if (typed)",
      ],
    ],
  },
  {
    name: "goneFlagForItself",
    what: "a device says of a task that its student deletes by itself that it goes with its event",
    research: [],
    patches: [
      [
        QUEUE_EDIT,
        "...deleteOne(edit, rows, rows, getShownTasks(edit, records)),",
        `...deleteOne(
      edit,
      rows,
      rows,
      edit.kind === "task" && rows.some(isMove)
        ? ["owner"]
        : getShownTasks(edit, records),
      rows.findLast(isMove),
    ),`,
      ],
    ],
  },
  // `gone` for one change of a task that the account still has.
  {
    name: "goneTakesItem",
    what: "the answer to one change takes away a living task, with all that waits on it",
    research: [],
    patches: [
      [
        ANSWER,
        "(ref) => !isDeleted.has(keyOf(ref)) && !comes.has(keyOf(ref)),",
        "(ref) => !isDeleted.has(keyOf(ref)),",
      ],
    ],
  },
  {
    name: "goneTakesOthers",
    what: "a change that is over takes the other changes of its task along",
    research: [],
    patches: [
      [
        OFFERS,
        "  const own = getOwnTexts(kind, rows, fields ?? {})\n  draft.unqueue(rows)\n",
        "  const own = getOwnTexts(kind, rows, fields ?? {})\n  draft.unqueue(draft.rowsOf(ref))\n",
      ],
    ],
  },
  {
    name: "goneSaysNothing",
    what: "a text goes with the change that is over, and no line offers it",
    research: [],
    patches: [
      [
        OFFERS,
        "    isMissed: isOtherText({ ...ref, fields: own }, find(ref) ?? {}),",
        "    isMissed: false,",
      ],
    ],
  },
  {
    name: "goneOffersShown",
    what: "a line offers the text of a change that is over, and that text is on the screen",
    research: [],
    patches: [
      [
        OFFERS,
        "    isMissed: isOtherText({ ...ref, fields: own }, find(ref) ?? {}),",
        "    isMissed: hasTextBeside(kind, own, {}),",
      ],
    ],
  },
  {
    name: "goneOffersLiving",
    what: "the line of a deleted event holds a living task, for a change of it that is over",
    research: [],
    patches: [[OFFERS, "    .filter(({ isMissed }) => isMissed)\n", ""]],
  },
]
