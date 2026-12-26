import {
  add,
  backUpServer,
  bringBack,
  bringBackText,
  type Case,
  clone,
  color,
  define,
  demand,
  edit,
  EVENT,
  note,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  type,
  wait,
} from "./cases"
import { closeLine, typeTask } from "./lineCases"
import { hasNoLine } from "./lineEndCases"
import type { Action } from "./script"
import type { End } from "./world"

// The student asked for a text again, and a deletion throws it away once more.

const bringClosedBack = (d: number, n = 0): Action => ({
  a: "restoreOffer",
  d,
  n,
  closed: true,
})
/** The real server cuts a page by its bytes: the next item is on another one. */
const LONG = "typed ".repeat(60).trim()
/** In a line that the student finds in the list. */
const offersOpen =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const open = (devices[d]?.offers ?? []).filter(({ closed }) => !closed)
    demand(
      JSON.stringify(open).includes(text),
      `an open line with ${text} on device ${d}`,
      devices[d]?.offers,
    )
  }
/** One line waits for the account, and the student finds another one in the list. */
const waitsBeside =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const lines = (devices[d]?.offers ?? []).filter(({ fields, tasks }) =>
      JSON.stringify([fields, tasks]).includes(text),
    )
    demand(
      lines.length === 2 &&
        lines.some(({ restored }) => restored) &&
        lines.some(({ closed }) => !closed),
      `one line with ${text} that waits and an open one on device ${d}`,
      devices[d]?.offers,
    )
  }
/** Only in a line that the student closed. */
const keepsClosed =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const lines = (devices[d]?.offers ?? []).filter((offer) =>
      JSON.stringify(offer).includes(text),
    )
    demand(
      lines.length === 1 &&
        lines.every(({ closed, restored }) => closed && !restored),
      `one closed line with ${text} on device ${d}`,
      devices[d]?.offers,
    )
  }
/**
 * The title of the first event left the devices twice, with a new event in between: one
 * line for each, of the same text.
 */
const lostTwice: readonly Action[] = [
  add(0),
  sync(0),
  signIn(1),
  sync(1),
  signIn(2),
  sync(2),
  type(0, "typed"),
  sync(0),
  remove(1),
  sync(1),
  sync(0),
  sync(2),
  bringBack(1),
  sync(1),
  sync(2),
  type(2, "between"),
  sync(2),
  type(2, "typed"),
  sync(2),
  remove(1),
  sync(1),
  sync(0),
]
const closeSecond: Action = { a: "closeOffer", d: 0, n: 1 }
/** Device 1 deletes the task, and had not heard of the last text of device 0. */
const deletedWith = (value: string) => [
  typeTask(0, value),
  sync(0),
  remove(1, 1),
  sync(1),
]

type Prepared = {
  readonly isCopied?: boolean
  readonly hasNote?: boolean
  readonly hasTask?: boolean
}
const write = (d: number, value: string, more: string, hasNote = false) => [
  type(d, value),
  ...(hasNote ? [type(d, more, note)] : []),
]
/**
 * Device 0 has a line of "asked" from before a restore of the server, under an id of its
 * own, because the event was deleted once more with "old".
 */
const underItsOwnId = ({
  isCopied,
  hasNote,
  hasTask = true,
}: Prepared = {}): readonly Action[] => [
  add(0),
  ...(hasTask ? [add(0, 1)] : []),
  sync(0),
  sync(1),
  sync(2),
  backUpServer,
  ...write(0, "old", "old note", hasNote),
  remove(1),
  sync(1),
  sync(0),
  wait(10 * 24),
  restoreServer,
  sync(0),
  sync(1),
  ...write(1, "old", "old note", hasNote),
  sync(1),
  ...write(0, "asked", "secret", hasNote),
  remove(2),
  sync(2),
  sync(0),
  wait(22 * 24),
  restoreServer,
  sync(0),
  sync(2),
  ...(isCopied ? [clone(0)] : []),
]
/** And the same title again in the event that the restore gave back, deleted here. */
const typedAgain = (
  prepared: Prepared,
  ...end: readonly Action[]
): readonly Action[] => [
  ...underItsOwnId(prepared),
  typeTask(0, "typed"),
  remove(1, 1),
  sync(1),
  sync(0),
  ...write(0, "asked", "secret", prepared.hasNote),
  remove(0),
  ...end,
]
/** Another device deletes that event with "other", which device 0 does not know yet. */
const deletedWithOther: readonly Action[] = [
  type(1, "other"),
  sync(1),
  remove(2),
  sync(2),
]
const askedTwice = (...end: readonly Action[]): readonly Action[] =>
  typedAgain({}, ...deletedWithOther, ...end)
/** Then device 2 gives "other" back before device 0 sends its two texts. */
const waitsTwice = (
  between: readonly Action[],
  ...end: readonly Action[]
): readonly Action[] =>
  askedTwice(
    bringBackText(2, "other"),
    sync(2),
    bringBackText(0, "asked"),
    ...between,
    bringBack(0),
    ...end,
  )
const change = (d: number, n = 0): Action => ({
  ...type(d, "changed"),
  n,
})
/**
 * The account is full, so nothing of device 0 arrives, and it asks for its two lines.
 * Its copy sends the one and writes over it, so the other one waits alone.
 */
const refusedOnce: readonly Action[] = [
  bringBackText(2, "other"),
  { a: "fillAccounts", isFull: true },
  bringBackText(0, "asked"),
  bringBack(0),
  sync(0),
  { a: "fillAccounts", isFull: false },
  bringBackText(3, "asked"),
  change(3, 1),
  sync(3),
]

/** Device 0 has deleted "asked", and the account has "other" of that event. */
export const otherIsThere: readonly Action[] = [
  add(0),
  add(0, 1),
  sync(0),
  sync(1),
  typeTask(0, "typed"),
  remove(1, 1),
  sync(1),
  sync(0),
  type(0, "asked"),
  remove(0),
  type(1, "other"),
  sync(1),
]
/** The second item of "asked" is changed, and device 1 gives "other" to the first one. */
const againAndChanged: readonly Action[] = [
  bringBackText(0, "asked"),
  { ...type(0, "changed"), n: 1 },
  sync(1),
  bringBack(1),
  sync(1),
  sync(0),
  sync(1),
  sync(0),
]
/** [Restaurer] while a request of the device is on its way. */
export const pressDuring = (d: number): Action => ({
  a: "slow",
  d,
  e: d,
  does: "press",
  minutes: 0,
  kind: 0,
  n: 0,
  field: 0,
  fate: "ok",
})

/** As before, and the student typed the text in an item of its own too, which loses later. */
const typedElsewhereToo: readonly Action[] = [
  ...otherIsThere,
  pressDuring(0),
  bringBackText(0, "asked"),
  { ...type(0, "changed"), n: 2 },
  type(0, "asked"),
  sync(1),
  bringBack(1),
  sync(1),
  { a: "wait", hours: 1 },
  type(1, "later"),
  sync(1),
  sync(0),
  sync(1),
  sync(0),
]

export const ASKED_AGAIN: readonly Case[] = [
  // One press, and no line was ever closed by the student.
  define(
    "asked again: the event of the task is deleted before the account has it, and the line opens",
    script([EVENT, TASK], 0, [
      add(0),
      add(0, 1),
      sync(0),
      sync(1),
      ...deletedWith("typed"),
      sync(0),
      bringBack(0),
      sync(0),
      remove(1),
      bringBack(1),
      sync(1),
    ]),
    { check: offersOpen(1, "typed") },
  ),
  // Device 2 had not read "other", so its deletion brings it along. The line of device 0
  // moves for it, and the title that it was giving back loses against "other".
  define(
    "asked again: another title takes the line, and the one asked for has an open line",
    script(
      [EVENT, TASK],
      1,
      [
        type(0, "asked for"),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        typeTask(0, "typed"),
        sync(0),
        remove(1, 1),
        sync(1),
        sync(0),
        remove(0),
        type(1, "other"),
        sync(1),
        remove(2),
        sync(2),
        bringBack(0),
        bringBackText(2, "other"),
        sync(2),
        sync(0),
      ],
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked for") },
  ),
  // Device 0 has a line of "asked" from before the restore, and the same title again in
  // the event that the restore gave back. It asks for both, and "other" comes with the
  // deletion of that event. One line cannot wait for two items, so there is one more.
  define(
    "asked again: two lines of the same text wait, and a deletion of one item opens one more",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        backUpServer,
        type(1, "before"),
        type(0, "asked"),
        sync(1),
        remove(2),
        sync(2),
        sync(0),
        bringBackText(0, "before"),
        remove(0),
        restoreServer,
        sync(0),
        typeTask(0, "typed"),
        remove(1, 1),
        sync(1),
        sync(0),
        type(0, "asked"),
        remove(0),
        type(1, "other"),
        sync(1),
        bringBackText(0, "asked"),
        bringBack(0),
        step(0),
        signOut(0),
      ],
      { devices: 3, page: 1 },
    ),
    { check: waitsBeside(0, "asked") },
  ),
  // The two items hold the same text, and each line is about its own: what the student does
  // with one says nothing of the other one.
  define(
    "asked again: two lines of the same text wait, one item is rewritten, and the other one loses",
    script([EVENT, TASK], 0, waitsTwice([change(0)], sync(0)), { devices: 3 }),
    { check: offersOpen(0, "asked") },
  ),
  define(
    "asked again: two lines of the same text wait, one item is deleted between two pages, and the other one loses",
    script([EVENT, TASK], 0, waitsTwice([], step(0), remove(0), sync(0)), {
      devices: 3,
      page: 1,
    }),
    { check: offersOpen(0, "asked") },
  ),
  define(
    "asked again: two lines of the same text wait, and the device downloads everything",
    script(
      [EVENT, TASK],
      0,
      askedTwice(
        bringBackText(2, "other"),
        sync(2),
        backUpServer,
        bringBackText(0, "asked"),
        change(0),
        bringBack(0),
        restoreServer,
        sync(0),
      ),
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // The student closed the line of "asked" that was there. The other one moves onto it.
  define(
    "asked again: a line moves onto the one that the student closed, which stays closed",
    script([EVENT, TASK], 0, askedTwice(closeLine(0), bringBack(0), sync(0)), {
      devices: 3,
    }),
    { check: keepsClosed(0, "asked") },
  ),
  // The first "asked" came back and is rewritten, so its line waits for that item. The
  // second one is typed in the event that the restore gave back, and nobody sent it.
  define(
    "asked again: a text typed again has a line, while a line of the same text waits",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(2),
        backUpServer,
        sync(1),
        type(1, "old"),
        sync(1),
        type(0, "asked"),
        remove(2),
        sync(2),
        sync(0),
        restoreServer,
        sync(0),
        sync(2),
        bringBackText(0, "asked"),
        change(0, 1),
        type(0, "asked"),
        sync(1),
        remove(2),
        sync(2),
        sync(0),
      ],
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // The open line said the text already. Device 1 brings all of it back and writes over the
  // task: "the line closes by itself" (`design.md`), in the page that takes the text away.
  define(
    "asked again: an open line of the same text closes by itself, because another device brought it back",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        typeTask(0, "asked"),
        sync(0),
        sync(1),
        type(0, "first"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "second"),
        sync(2),
        bringBack(1),
        sync(0),
        bringBack(2),
        sync(2),
        sync(0),
        type(2, "third"),
        sync(2),
        remove(0),
        sync(0),
        sync(1),
        bringBack(1),
        typeTask(1, "later"),
        sync(1),
        bringClosedBack(0),
        sync(0),
      ],
      { devices: 3 },
    ),
  ),
  // The line that waits says the text of the task already, and another task of the same
  // text joins it: the deletion opens it in the join.
  define(
    "asked again: a deletion in a join opens the line that waits",
    script(
      [EVENT, TASK],
      0,
      [
        backUpServer,
        signIn(0),
        add(0),
        { a: "add", d: 0, kind: 1, n: 1 },
        sync(0),
        signIn(1),
        signIn(2),
        signIn(3),
        type(1, "between"),
        sync(1),
        remove(2),
        sync(2),
        {
          a: "slow",
          d: 0,
          e: 0,
          does: "changeOwner",
          minutes: 1,
          kind: 1,
          n: 1,
          field: 0,
          fate: "ok",
        },
        bringBack(0),
        restoreServer,
        signIn(3),
        remove(3),
        remove(3, 1),
        sync(3),
        signIn(0),
      ],
      { devices: 4, signedIn: false },
    ),
  ),
  // The limit of `design.md`: the student closed a line of this text, and brings it back
  // from another one.
  define(
    "asked again: a line with the same text was closed, and keeps it without a notice",
    script(
      [EVENT],
      0,
      [signIn(0), ...lostTwice, closeSecond, bringBack(0), sync(0)],
      { devices: 3, signedIn: false },
    ),
    { check: keepsClosed(0, "typed") },
  ),
  define(
    "asked again: a line with the same text was closed, and keeps it at the next join",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        signIn(0),
        ...lostTwice,
        closeSecond,
        bringBack(0),
        restoreServer,
        signIn(2),
        sync(2),
        bringBack(2),
        sync(2),
        remove(2),
        sync(2),
        signIn(0),
        sync(0),
      ],
      { devices: 3, signedIn: false },
    ),
    { check: keepsClosed(0, "typed") },
  ),
  // Only the task comes back: device 0 brought the event back with another title. "A closed
  // line does not wait" (`design.md`), so nothing holds the text after these 30 days.
  define(
    "asked again: a part of a closed line comes back on its last day, and loses after it",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, 1),
        typeTask(0, "asked"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "other"),
        sync(0),
        bringBack(0),
        closeLine(1),
        step(0),
        sync(1),
        typeTask(0, "later"),
        wait(30 * 24 - 1),
        bringClosedBack(1),
        sync(0),
        wait(2),
        sync(1),
      ],
      { page: 1 },
    ),
    { check: hasNoLine(1) },
  ),
  // The deletion of the task that came back waits. Until it left, the text is
  // only offered: made again under this id, it would leave with the deletion.
  define(
    "asked again: the student deletes the task that came back, and it stays deleted",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, 1),
        sync(0),
        sync(1),
        ...deletedWith(LONG),
        sync(0),
        sync(2),
        bringBack(0),
        sync(0),
        remove(1),
        sync(1),
        closeLine(2),
        sync(2),
        bringBack(2),
        bringClosedBack(2, 2),
        remove(2, 1),
      ],
      { devices: 3, page: 1 },
    ),
    { check: offersOpen(2, LONG) },
  ),
  // The same, once the line of the event is gone: before that, the task joins that line.
  define(
    "asked again: the student deletes the task that came back after its event, and it stays deleted",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, 1),
        sync(0),
        sync(1),
        ...deletedWith(LONG),
        sync(0),
        sync(2),
        bringBack(0),
        sync(0),
        remove(1),
        sync(1),
        closeLine(2),
        sync(2),
        bringBack(2),
        sync(2),
        bringClosedBack(2, 2),
        remove(2, 1),
      ],
      { devices: 3, page: 1 },
    ),
    { check: offersOpen(2, LONG) },
  ),
  // The judge knows for a copy of a phone too what the student asked for there.
  define(
    "asked again: a copy of the phone says at the sign-out what it still offers",
    script([EVENT], 0, [
      add(0),
      sync(0),
      sync(1),
      type(0, "typed"),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
      clone(1),
      { a: "signOut", d: 2, mode: "remove" },
    ]),
  ),
  define(
    "asked again: the student deletes the text that came back beside, and the other one is rewritten",
    script([EVENT], 1, [
      type(0, "asked"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "a note", note),
      bringBack(1),
      sync(1),
      sync(0),
      bringBack(0),
      remove(0, 0, 1),
      type(1, "other"),
      sync(1),
      sync(0),
    ]),
    { check: hasNoLine(0) },
  ),
  // "A line that waits for the account is touched only for its own item" (`design.md`).
  // Here for a text that lost and gets a line: the line of the other item says the same.
  define(
    "asked again: a text loses, and the line of the same text that waits goes on",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        { isCopied: true },
        ...deletedWithOther,
        ...refusedOnce,
        bringBackText(0, "asked"),
        change(0, 2),
        edit(0, color),
      ),
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  define(
    "asked again: a text loses, and the line of the same text that waits goes on when the device downloads everything",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        { isCopied: true },
        ...deletedWithOther,
        ...refusedOnce,
        backUpServer,
        bringBackText(0, "asked"),
        change(0, 2),
        restoreServer,
      ),
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // The other line is over a page before: a line there would close at the next page.
  define(
    "asked again: a text loses once the item of the line of the same text is back with another one",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        { isCopied: true },
        ...deletedWithOther,
        ...refusedOnce,
        bringBackText(0, "asked"),
        change(0, 2),
      ),
      { devices: 3, page: 1 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // The copy did all of it first, so the line opens on the page that gives its item back.
  define(
    "asked again: a text loses, and the line of the same text opens with its item back already",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        {},
        ...deletedWithOther,
        bringBackText(2, "other"),
        sync(2),
        bringBackText(0, "asked"),
        bringBack(0),
        clone(0),
        { ...type(3, "win"), n: 0 },
        sync(3),
        bringBackText(3, "asked"),
        change(3, 2),
        sync(3),
      ),
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // For an open line that makes room for another text.
  define(
    "asked again: an open line moves, and the line of the same text that waits goes on",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        { isCopied: true, hasNote: true },
        bringBackText(3, "asked"),
        { ...type(3, "other note", note), n: 1 },
        sync(3),
        type(1, "other"),
        sync(1),
        bringBack(0),
        type(0, "edited"),
      ),
      { devices: 3 },
    ),
    { check: offersOpen(0, "secret") },
  ),
  define(
    "asked again: an open line moves between two pages, and the line of the same text that waits goes on",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        { isCopied: true, hasNote: true },
        type(1, "other"),
        sync(1),
        bringBack(0),
        type(0, "edited"),
        step(0),
        bringBackText(3, "asked"),
        { ...type(3, "other note", note), n: 1 },
        sync(3),
      ),
      { devices: 3, page: 1 },
    ),
    { check: offersOpen(0, "secret") },
  ),
  // For the text of the item itself, thrown away once more.
  define(
    "asked again: the same text is deleted once more, and the line of an earlier one that waits goes on",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(2),
        backUpServer,
        sync(1),
        type(1, "old"),
        sync(1),
        type(0, "asked"),
        remove(2),
        sync(2),
        sync(0),
        clone(0),
        restoreServer,
        sync(2),
        step(0),
        step(0),
        step(0),
        type(0, "asked"),
        remove(2),
        sync(2),
        bringBackText(0, "asked"),
        bringBackText(3, "asked"),
        type(3, "changed"),
        sync(3),
        step(0),
        step(0),
        step(0),
        step(0),
        wait(35 * 24),
      ],
      { devices: 3, page: 1 },
    ),
  ),
  // And it does not say that the student read the text: it is in no list.
  define(
    "asked again: a line that waits does not say that the text beside was read",
    script(
      [EVENT, TASK],
      0,
      askedTwice(
        bringBackText(2, "other"),
        sync(2),
        bringBackText(0, "asked"),
        change(0),
        bringBack(0),
        clone(0),
        sync(3),
        bringBackText(3, "asked"),
        change(3, 2),
        sync(3),
      ),
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // The copy with another note is no copy of all its texts, so the line that waits does
  // not see this one lose.
  define(
    "asked again: a line that waits does not say that the text beside was read, when one copy has another note",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        sync(0),
        sync(2),
        backUpServer,
        ...write(0, "asked", "secret", true),
        remove(2),
        sync(2),
        sync(0),
        clone(0),
        restoreServer,
        sync(2),
        step(0, "ok"),
        step(0, "ok"),
        type(0, "asked"),
        remove(2),
        sync(2),
        bringBackText(0, "asked"),
        { ...type(0, "plain", note), n: 1 },
        bringBackText(3, "asked"),
        change(3),
        sync(3),
      ],
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // The open line of the other item says "asked" since 22 days when this one loses. "With
  // 30 new days" (`design.md`): the student sees the text on the screen until now.
  define(
    "asked again: a text loses, and the open line that says it already has 30 new days",
    script(
      [EVENT, TASK],
      0,
      typedAgain(
        { isCopied: true },
        bringBackText(3, "asked"),
        change(3, 1),
        bringBackText(0, "asked"),
        change(3),
        sync(3),
        wait(35 * 24),
      ),
      { devices: 3 },
    ),
  ),
  // The text is on the screen as the item of the other line only, and leaves it again.
  define(
    "asked again: an open line stays open when the item of another line with its text is back",
    script(
      [EVENT],
      0,
      [
        ...underItsOwnId({ isCopied: true, hasTask: false }),
        type(0, "asked"),
        sync(0),
        { a: "fillAccounts", isFull: true },
        bringBackText(0, "asked"),
        sync(0),
        remove(2),
        sync(2),
        sync(0),
        { a: "fillAccounts", isFull: false },
        bringBackText(3, "asked"),
        change(3, 1),
        sync(3),
      ],
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked") },
  ),
  // Two devices and ordinary actions: the first item is still waiting when the student
  // brings the same text back again, and changes the second one.
  define(
    "asked again: the same text is brought back twice around a full account, and the first item loses",
    script([EVENT, TASK], 0, [
      ...otherIsThere,
      { a: "fillAccounts", isFull: true },
      bringBack(0),
      sync(0),
      { a: "fillAccounts", isFull: false },
      ...againAndChanged,
    ]),
    { check: offersOpen(0, "asked") },
  ),
  define(
    "asked again: the same text is brought back twice, first during a request, and the first item loses",
    script([EVENT, TASK], 0, [
      ...otherIsThere,
      pressDuring(0),
      ...againAndChanged,
    ]),
    { check: offersOpen(0, "asked") },
  ),
  // The text in the item of its own must not hide that the one brought back was lost.
  define(
    "asked again: a text brought back twice is lost, while another item has the same text",
    script([EVENT, TASK], 1, typedElsewhereToo),
    { check: offersOpen(0, "asked") },
  ),
  define(
    "asked again: a text brought back twice is lost between two pages, while another item has the same text",
    script([EVENT, TASK], 1, typedElsewhereToo, { page: 1 }),
    { check: offersOpen(0, "asked") },
  ),
  // The student who deleted it had read the text, so nobody is owed a line.
  define(
    "asked again: the account has the text, the answer is lost, and another device deletes it",
    script(
      [EVENT],
      1,
      [
        type(0, "asked"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        bringBack(0),
        step(0, "loseAnswer"),
        sync(2),
        remove(2),
        sync(2),
      ],
      { devices: 3 },
    ),
    { check: hasNoLine(0) },
  ),
]
