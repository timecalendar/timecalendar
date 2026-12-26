import {
  add,
  all,
  CALENDAR,
  type Case,
  clone,
  define,
  edit,
  EVENT,
  lines,
  MARK,
  offersNothing,
  remove,
  script,
  step,
  sync,
  TASK,
  type,
} from "./cases"
import type { Action } from "./script"

// A phone is copied while a change waits on it, and the copy changes the same field.
// The change of the copy names the one of the phone in `replaces`, so the server
// remembers both ids with the first answer.

type Spot = { readonly bug: string; readonly one: Case }
const [LAPTOP, PHONE, COPY, SECOND_COPY] = [0, 1, 2, 3]
const text = 0

const story = (
  name: string,
  kind: number,
  actions: readonly Action[],
  check: Case["check"],
  accepts: Case["accepts"] = [],
): Case =>
  define(
    `copied phone: ${name}`,
    script([kind], 0, [add(LAPTOP), sync(LAPTOP), sync(PHONE), ...actions]),
    { check, accepts },
  )

/** The laptop deletes the item. Nobody has heard of it when the phone is copied. */
const typedOver: readonly Action[] = [
  remove(LAPTOP),
  type(PHONE, "first", text),
  clone(PHONE),
  type(COPY, "second", text),
  sync(LAPTOP),
]
const eachItsOwn = all(
  offersNothing(LAPTOP),
  lines(PHONE, "first"),
  lines(COPY, "second"),
)

const SPOTS: readonly Case[] = [
  story(
    "its event was deleted, and the copy sends its text first",
    EVENT,
    [...typedOver, sync(COPY), sync(PHONE)],
    eachItsOwn,
  ),
  story(
    "its task was deleted, and the copy sends its text first",
    TASK,
    [...typedOver, sync(COPY), sync(PHONE)],
    eachItsOwn,
  ),
  story(
    "a copy of the copy sends its text first, and it replaced two changes",
    EVENT,
    [
      ...typedOver,
      clone(COPY),
      type(SECOND_COPY, "third", text),
      sync(SECOND_COPY),
      sync(PHONE),
      sync(COPY),
    ],
    all(eachItsOwn, lines(SECOND_COPY, "third")),
  ),
  story(
    "each answer is lost once, so each request is sent twice",
    EVENT,
    [
      ...typedOver,
      step(COPY, "loseAnswer"),
      step(PHONE, "loseAnswer"),
      sync(PHONE),
      sync(COPY),
    ],
    eachItsOwn,
  ),
]

const fromBackup = (lost: boolean): readonly Action[] => [
  remove(LAPTOP),
  type(PHONE, "first", text),
  { a: "backUp", d: PHONE },
  type(PHONE, "second", text),
  sync(LAPTOP),
  sync(PHONE),
  { a: "fromBackup", d: PHONE, lost },
  sync(COPY),
]
const OTHERS: readonly Case[] = [
  story(
    "its event was deleted, and the phone sends its text first",
    EVENT,
    [...typedOver, sync(PHONE), sync(COPY)],
    eachItsOwn,
  ),
  story(
    "its task was deleted, and the phone sends its text first",
    TASK,
    [...typedOver, sync(PHONE), sync(COPY)],
    eachItsOwn,
  ),
  story(
    "nobody deletes the item, so the last text stays, and no line comes",
    EVENT,
    [
      type(PHONE, "first", text),
      clone(PHONE),
      type(COPY, "second", text),
      sync(COPY),
      sync(PHONE),
    ],
    offersNothing(PHONE, COPY),
  ),
  story(
    // The account had the second text: it replaced the first one, and stays the answer.
    "the account took the second text before the deletion",
    EVENT,
    [
      type(PHONE, "first", text),
      clone(PHONE),
      type(COPY, "second", text),
      remove(LAPTOP),
      sync(COPY),
      sync(LAPTOP),
      sync(PHONE),
    ],
    all(lines(LAPTOP, "second"), lines(PHONE, "second"), lines(COPY, "second")),
  ),
  story(
    // One line more than before: "first" was on the screen of the old backup.
    "an old backup of the phone comes to a new one, and offers its own text",
    EVENT,
    fromBackup(false),
    all(lines(PHONE, "second"), lines(COPY, "first")),
  ),
  story(
    "a phone is put back from its own backup, and offers the text of that backup",
    EVENT,
    fromBackup(true),
    lines(COPY, "first"),
    ["lostDevice"],
  ),
  story(
    "its calendar was removed, and its name is not offered",
    CALENDAR,
    [...typedOver, sync(COPY), sync(PHONE)],
    offersNothing(PHONE, COPY),
  ),
  ...[false, true].map((isRemoved) =>
    define(
      `copied phone: its calendar was merged with the one of the laptop${isRemoved ? ", and removed" : ""}`,
      script([CALENDAR], 0, [
        add(LAPTOP),
        add(PHONE),
        sync(LAPTOP),
        // The account has merged the two, and the phone has not heard it.
        step(PHONE, "loseAnswer"),
        ...(isRemoved ? [remove(LAPTOP), sync(LAPTOP)] : []),
        type(PHONE, "first", text),
        clone(PHONE),
        type(COPY, "second", text),
        sync(COPY),
        sync(PHONE),
      ]),
      {
        accepts: isRemoved ? ["removedCalendar"] : [],
        check: offersNothing(PHONE, COPY),
      },
    ),
  ),
  // The mark of a class is never deleted, so no answer is `gone`.
  story(
    "the mark of a class keeps the last text",
    MARK,
    [edit(PHONE), clone(PHONE), edit(COPY), sync(COPY), sync(PHONE)],
    offersNothing(PHONE, COPY),
  ),
]

/** Each is lost without a word when the server says that a newer text won. */
export const COPIED_PHONE_SPOTS: readonly Spot[] = SPOTS.map((one) => ({
  bug: "replacedIsOlder",
  one,
}))
export const COPIED_PHONE_CASES: readonly Case[] = [...SPOTS, ...OTHERS]
