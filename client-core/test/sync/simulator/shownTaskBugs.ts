import type { Bug } from "./bugs"

// What could go wrong with the tasks that the deletion of an event names. Each one is
// found by the scripts of `shownTaskCases.ts`.

const SERVER = "test/sync/simulator/server.ts"
const REQUEST = "src/sync/engine/request.ts"
const CLIENT = "src/sync/engine/client.ts"
const QUEUE_EDIT = "src/sync/engine/queueEdit.ts"

export const SHOWN_TASK_BUGS: readonly Bug[] = [
  {
    name: "shownTasksOnlySome",
    what: "the deletion of an event that showed no task does not say so",
    research: [],
    patches: [
      [
        REQUEST,
        '...(kind === "personalEvent" && {',
        '...(kind === "personalEvent" && fields.length > 0 && {',
      ],
    ],
  },
  {
    name: "shownTasksIgnored",
    what: "the server does not read which tasks an event showed when it was deleted",
    research: [],
    patches: [
      [SERVER, "shown?.includes(item.record) === false", "false && shown"],
    ],
  },
  {
    name: "shownTasksWaiting",
    what: "the deletion of an event names every task that waits, also one that was not on it",
    research: [],
    patches: [
      [
        REQUEST,
        "  for (const row of placeMoves(getSendable(queue), getEvent)) {",
        `  const waiting = queue.filter(({ kind }) => kind === "task")
  const names = waiting.map(({ record }) => record)
  for (const one of placeMoves(getSendable(queue), getEvent)) {
    const isNaming = isEventDeletion(one)
    const row = isNaming ? { ...one, fields: [...one.fields, ...names] } : one`,
      ],
    ],
  },
  {
    name: "shownTasksNone",
    what: "the deletion of an event names no task, also when it showed some",
    research: [],
    patches: [
      [
        QUEUE_EDIT,
        '  kind === "personalEvent"\n    ? records',
        "  !kind\n    ? records",
      ],
    ],
  },
  {
    name: "restoreSeesAll",
    what: "a press on [Restaurer] says that it saw all that the device has read",
    research: [],
    patches: [
      [
        CLIENT,
        "        restoreOffer({ draft, newId, isQueued }, offer)",
        `        const seen = snapshot.memory?.position ?? 0
        const enqueue = draft.enqueue.bind(draft)
        draft.enqueue = (row) => enqueue({ ...row, seen })
        restoreOffer({ draft, newId, isQueued }, offer)`,
      ],
    ],
  },
]
