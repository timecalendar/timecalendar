import {
  add,
  backUpServer,
  type Case,
  define,
  EVENT,
  holds,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  step,
  sync,
  TASK,
  type,
  undo,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// Edge case 128: a student types a text and deletes it on the same device, before the
// account has it. Another device makes the item show again with the older text. Then the
// controls: a text that the deleting device did not show, or that another one had, lives.

const [event, task] = [0, 1]
/** The events, in the order of their creation. The task is on the first one. */
const [HERE, THERE] = [0, 1]
/** Who moves the task, who types in it, and who only reads. */
const [A, B, C] = [0, 1, 2]

const write = (d: number, value: string) => type(d, value, 0, task)
const deleteHere = (d: number) => remove(d, event, HERE)
/** The move comes to the account before anything of the others. */
const moved: readonly Action[] = [
  { a: "changeOwner", d: A, n: 0, to: THERE },
  sync(A),
]
const typedTwice = [write(B, "first"), write(B, "mine")]
const unheard = [...typedTwice, step(B, "loseAnswer")]
/** The account had "first", and nobody else but those who sync before the restore. */
const takenAndTypedOver = (before: readonly Action[]): readonly Action[] => [
  backUpServer,
  write(B, "first"),
  sync(B),
  ...before,
  restoreServer,
  write(B, "mine"),
  deleteHere(B),
]

const story = (
  name: string,
  actions: readonly Action[],
  checks: readonly ((end: End) => void)[] = [],
) =>
  define(
    `deleted text: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(A, event),
        add(A, event),
        { ...type(A, "Here"), n: HERE },
        { ...type(A, "There"), n: THERE },
        add(A, task, HERE),
        write(A, "old"),
        sync(A),
        sync(B),
        sync(C),
        ...actions,
      ],
      { devices: 3 },
    ),
    {
      check:
        checks.length > 0
          ? (end) => {
              for (const check of checks) check(end)
            }
          : null,
    },
  )
const ends = (...texts: readonly string[]) =>
  holds("task", ...texts.map((text) => ({ text })))
const nowhere = [ends("old"), offersNothing(A, B, C)]

const ACCEPTED: readonly Case[] = [
  story(
    "the task had moved to another event",
    [write(B, "mine"), deleteHere(B), ...moved, sync(B)],
    nowhere,
  ),
  story(
    "a restore takes the second of two texts, and the task had moved",
    [backUpServer, ...unheard, restoreServer, deleteHere(B), ...moved, sync(B)],
    nowhere,
  ),
  story(
    "the same with one text",
    [
      backUpServer,
      write(B, "mine"),
      step(B, "loseAnswer"),
      restoreServer,
      deleteHere(B),
      ...moved,
      sync(B),
    ],
    nowhere,
  ),
  story(
    "the same, and its device had the answer",
    [
      backUpServer,
      ...typedTwice,
      sync(B),
      restoreServer,
      deleteHere(B),
      ...moved,
      sync(B),
    ],
    nowhere,
  ),
  story(
    "a restore takes a text, and the student types another one over it",
    [...takenAndTypedOver([]), ...moved, sync(B)],
    nowhere,
  ),
  story(
    "the event had another name, and is offered with the older text",
    [
      { ...type(A, "Renamed"), n: HERE },
      write(B, "mine"),
      deleteHere(B),
      sync(A),
      sync(B),
    ],
    [holds("task"), offers(B, "personalEvent", 1, "Renamed", "old")],
  ),
]

const CONTROLS: readonly Case[] = [
  story(
    "typed on one device and deleted on another, after the move",
    [...moved, write(B, "mine"), deleteHere(C), sync(C), sync(B)],
    [ends("mine")],
  ),
  story(
    "typed on one device and deleted on another, and the move comes first",
    [write(B, "mine"), deleteHere(C), ...moved, sync(B), sync(C)],
    [ends("mine")],
  ),
  story(
    "typed on one device and deleted on another, and the move comes last",
    [write(B, "mine"), deleteHere(C), sync(C), ...moved, sync(B)],
    [holds("task"), offers(B, "personalEvent", 1, "mine")],
  ),
  story(
    "the student takes the deletion back before the next sync",
    [write(B, "mine"), deleteHere(B), undo(B), ...moved, sync(B)],
    [ends("old", "mine")],
  ),
  story(
    "the student takes the deletion back after the next sync",
    [write(B, "mine"), deleteHere(B), ...moved, sync(B), undo(B), sync(B)],
    [ends("old", "mine")],
  ),
  story(
    "the device sends its text again after the restore, then deletes the event",
    [
      backUpServer,
      ...unheard,
      restoreServer,
      sync(B),
      deleteHere(B),
      ...moved,
      sync(B),
    ],
    [ends("mine")],
  ),
]

type Spot = { readonly bug: string; readonly one: Case }
/** Without a check of their own: the judge must miss the text by itself. */
export const DELETED_TEXT_SPOTS: readonly Spot[] = [
  {
    bug: "noRepair",
    one: story("another device had read the text that the student typed over", [
      ...takenAndTypedOver([sync(C)]),
      ...moved,
      sync(B),
      sync(C),
    ]),
  },
  {
    bug: "noRepair",
    one: story("another device had read the second text before the restore", [
      backUpServer,
      ...unheard,
      sync(C),
      restoreServer,
      deleteHere(B),
      ...moved,
      sync(B),
      sync(C),
    ]),
  },
  {
    bug: "noRepair",
    one: story(
      "the device compares after the restore, then deletes the event",
      [
        backUpServer,
        ...typedTwice,
        sync(B),
        restoreServer,
        sync(B),
        deleteHere(B),
        ...moved,
        sync(B),
      ],
    ),
  },
]

export const DELETED_TEXT_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...CONTROLS,
  ...DELETED_TEXT_SPOTS.map(({ one }) => one),
]
