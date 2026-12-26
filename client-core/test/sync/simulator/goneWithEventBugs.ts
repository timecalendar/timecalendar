import type { Bug } from "./bugs"

// What could go wrong with a task that a student deletes only because its event goes.
// Each one is found by the scripts of `goneWithEventCases.ts`.

const SERVER = "test/sync/simulator/server.ts"
const REQUEST = "src/sync/engine/request.ts"
const QUEUE_EDIT = "src/sync/engine/queueEdit.ts"

export const GONE_WITH_EVENT_BUGS: readonly Bug[] = [
  {
    name: "goneFlagNotSent",
    what: "a device deletes a task with its event, and does not say that it is why",
    research: [],
    patches: [[REQUEST, '(fields.includes("owner") && {', "(false && {"]],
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
        "...deleteOne(edit, rows, rows),",
        "...deleteOne(edit, rows, rows, rows.findLast(isMove)),",
      ],
    ],
  },
]
