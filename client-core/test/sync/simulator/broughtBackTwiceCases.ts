import {
  add,
  backUpServer,
  bringBack,
  bringBackText,
  type Case,
  define,
  EVENT,
  note,
  remove,
  restoreServer,
  script,
  step,
  sync,
  TASK,
  title,
  type,
  wait,
} from "./cases"
import { otherIsThere, pressDuring } from "./askedAgainCases"
import { lists } from "./goneWithEventCases"
import { typeTask } from "./lineCases"
import type { Action } from "./script"

// One text in two items that were brought back. What the line of the one says of the
// other, and what the judge asks for each.

const fill = (isFull: boolean): Action => ({ a: "fillAccounts", isFull })
const at = (n: number, action: Extract<Action, { a: "edit" }>): Action => ({
  ...action,
  n,
})

/** Two tasks that lost "asked". Both are brought back, the second to a full account. */
const twoTasks: readonly Action[] = [
  add(0),
  add(0),
  sync(0),
  sync(1),
  sync(2),
  type(0, "asked"),
  at(1, type(0, "asked")),
  type(1, "other"),
  at(1, type(1, "other too")),
  remove(2),
  remove(2),
  sync(2),
  sync(0),
  sync(1),
  fill(true),
  bringBack(0, 1),
  sync(0),
  fill(false),
  bringBack(0),
  bringBackText(1, "other"),
  sync(1),
  wait(48),
  sync(0),
]

/** The event has two texts, and each copy of it is changed at another one. */
const withNote = (
  /** [Restaurer] for the first copy, and what is changed there. */
  first: readonly Action[],
  second: Action,
): readonly Action[] => [
  ...otherIsThere.slice(0, -4),
  type(0, "asked"),
  type(0, "secret", note),
  remove(0),
  type(1, "other"),
  type(1, "other note", note),
  sync(1),
  ...first,
  bringBackText(0, "asked"),
  second,
  sync(1),
  bringBack(1),
  sync(1),
  sync(0),
  sync(1),
  sync(0),
]

/** Device 1 asked for "asked", the account took it, and the answer is lost. */
const answerLost: readonly Action[] = [
  add(0),
  sync(0),
  sync(1),
  type(0, "asked"),
  sync(0),
  remove(1),
  sync(1),
  bringBack(1),
  step(1, "loseAnswer"),
  sync(0),
]

/** No check of their own: the judge alone must say what is missing. */
export const BROUGHT_BACK_TWICE_SPOTS = [
  {
    bug: "lostUnsaid",
    one: define(
      "brought back twice: the judge misses a text that loses after a restore, when its item had been deleted before",
      script(
        [EVENT],
        0,
        [
          add(0),
          sync(0),
          sync(1),
          sync(2),
          type(0, "asked"),
          sync(0),
          remove(1),
          sync(1),
          sync(0),
          sync(2),
          backUpServer,
          bringBack(0),
          bringBack(1),
          sync(1),
          sync(2),
          remove(2),
          sync(2),
          restoreServer,
          sync(1),
          type(1, "other"),
          sync(1),
          sync(0),
          sync(1),
          sync(0),
        ],
        { devices: 3 },
      ),
      { accepts: ["restoredItem"] },
    ),
  },
  {
    bug: "losesTheFirstOfTwo",
    one: define(
      "brought back twice: the judge misses one that is lost while the account has it in another item",
      script([EVENT, TASK], 1, [
        type(0, "asked"),
        sync(0),
        sync(1),
        add(0, 0, 1),
        add(0, 1, 1),
        sync(0),
        sync(1),
        type(0, "typed", 0, 1),
        remove(1, 1),
        sync(1),
        sync(0),
        at(1, type(0, "asked")),
        remove(0, 0, 1),
        at(1, type(1, "other")),
        sync(1),
        pressDuring(0),
        bringBackText(0, "asked"),
        at(2, type(0, "changed")),
        sync(1),
        bringBack(1),
        sync(1),
        sync(0),
        type(1, "later"),
        sync(1),
        sync(0),
      ]),
    ),
  },
  {
    bug: "olderUnsaid",
    one: define(
      "brought back twice: the judge misses one that lost, when the device that deleted its item never read it",
      script([TASK], 0, [
        add(0),
        sync(0),
        sync(1),
        type(0, "old"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "asked"),
        sync(0),
        bringBack(1),
        sync(1),
        bringBack(0),
        step(0, "loseAnswer"),
        type(1, "renamed"),
        remove(1),
        sync(1),
        sync(0),
      ]),
    ),
  },
]

export const BROUGHT_BACK_TWICE: readonly Case[] = [
  // Each has a line of its own, so nothing hides that the first one lost.
  define(
    "brought back twice: the full account refuses one item, and another one with its text loses",
    script([TASK], 0, twoTasks, { devices: 3 }),
    { check: lists(0, "asked") },
  ),
  // The line of the first one says it since day 2. The other one waits for 30 days, as
  // every text that the account refused, and loses on day 31.
  define(
    "brought back twice: the item that the full account refused loses after a month",
    script(
      [TASK],
      0,
      [
        ...twoTasks,
        wait(29 * 24),
        sync(0),
        wait(12),
        bringBackText(1, "other too"),
        sync(1),
        sync(0),
      ],
      { devices: 3 },
    ),
    { check: lists(0, "asked") },
  ),
  define(
    "brought back twice: the note of the first item is changed, and it loses its title",
    script(
      [EVENT, TASK],
      0,
      withNote(
        [pressDuring(0), type(0, "mine", note)],
        at(1, type(0, "changed")),
      ),
    ),
    { check: lists(0, "asked") },
  ),
  // The account answers about the second item first. The line of the first deletion has
  // "other", and the task that nobody brought back.
  define(
    "brought back twice: the full account refuses the first item, whose note is changed, and it loses its title",
    script(
      [EVENT, TASK],
      0,
      withNote(
        [fill(true), bringBack(0), type(0, "mine", note), sync(0), fill(false)],
        at(1, type(0, "changed")),
      ),
    ),
    { check: lists(0, "asked", "other", "typed") },
  ),
  define(
    "brought back twice: the title of the first item is changed, and it loses its note",
    script(
      [EVENT, TASK],
      0,
      withNote(
        [pressDuring(0), type(0, "mine")],
        at(1, type(0, "changed", note)),
      ),
    ),
    { check: lists(0, "asked") },
  ),
  // The line of the second one is about that one only: it stays hidden.
  define(
    "brought back twice: two items have a line each, and only the one that lost is offered",
    script([TASK], 0, [...twoTasks.slice(0, -1), type(0, "changed"), sync(0)], {
      devices: 3,
    }),
    { check: lists(0, "asked") },
  ),
  // The student typed the same text in an item of its own, where a later edit takes its
  // place (D02, loss 1). The line was never about that one.
  define(
    "brought back twice: the text is typed in another item too, and a later edit takes its place there",
    script([EVENT], 1, [
      add(0, 0, 1),
      sync(0),
      sync(1),
      at(1, type(0, "asked")),
      remove(1, 0, 1),
      sync(1),
      sync(0),
      bringBack(0),
      type(0, "asked"),
      at(1, type(0, "changed")),
      wait(1),
      type(1, "later"),
      sync(1),
      sync(0),
    ]),
    { check: lists(0) },
  ),
  // The item was deleted with its event by a phone that had not read it, and that brought
  // both back. The text is in an item like another then.
  define(
    "brought back twice: the item is deleted with its event and comes back, and a later edit takes its place",
    script(
      [EVENT, TASK],
      0,
      [
        add(0, 0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        type(0, "asked", title, 1),
        sync(0),
        remove(1, 1),
        sync(1),
        sync(2),
        sync(0),
        bringBack(1),
        sync(1),
        bringBack(2),
        remove(0),
        sync(0),
        bringBack(0),
        sync(0),
        sync(2),
        sync(1),
        type(1, "renamed", title, 1),
        sync(1),
        sync(2),
      ],
      { devices: 3 },
    ),
    {},
  ),
  // The student read "asked" there, typed over it and deleted the item.
  define(
    "brought back twice: the answer is lost, and another device rewrites the text and deletes the item",
    script([TASK], 0, [
      ...answerLost,
      type(0, "renamed"),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { check: lists(1) },
  ),
  // Another device read "asked" there and typed over it, then this one deletes its event.
  define(
    "brought back twice: the answer is lost, and another device rewrites the text on an event deleted here",
    script([EVENT, TASK], 0, [
      add(0),
      add(0),
      add(0, 1),
      sync(0),
      sync(1),
      typeTask(0, "asked"),
      remove(1, 1),
      sync(1),
      sync(0),
      bringBack(0),
      step(0, "loseAnswer"),
      sync(1),
      typeTask(1, "renamed"),
      { a: "changeOwner", d: 1, n: 0, to: 1 },
      sync(1),
      remove(0, 0, 1),
      sync(0),
    ]),
    { check: lists(0, "personalEvent title 4", "renamed") },
  ),
  // The first item has the text, on the screen and in the account.
  define(
    "brought back twice: the second item is rewritten, and the first one keeps the text",
    script([EVENT, TASK], 0, [
      ...otherIsThere,
      pressDuring(0),
      bringBackText(0, "asked"),
      at(1, type(0, "changed")),
      sync(0),
    ]),
    { check: lists(0) },
  ),
  ...BROUGHT_BACK_TWICE_SPOTS.map(({ one }) => one),
]
