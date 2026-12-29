import {
  add,
  bringBack,
  bringBackText,
  type Case,
  define,
  demand,
  EVENT,
  remove,
  removeDuring,
  script,
  step,
  sync,
  TASK,
  type,
} from "./cases"
import { typeTask } from "./lineCases"
import type { Action } from "./script"
import {
  first,
  plain,
  remove as removeDate,
  save,
  second,
  task,
  third,
  weekly,
} from "./seriesEditScripts"
import type { End } from "./world"

// The student brings a text back, another phone had brought back another one of the same
// item, and the item is deleted before this phone knows. A deletion only brings the text
// that the account kept, so nothing says later which one lost.

/** All the texts in the list of this device, each as often as it is there. */
const lists =
  (d: number, ...texts: readonly string[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.offers ?? [])
      .filter(({ closed }) => !closed)
      .flatMap(({ fields, tasks }) => [
        fields,
        ...tasks.map((one) => one.fields),
      ])
      .map(({ text, title }) => JSON.stringify(text ?? title))
      .toSorted()
    demand(
      found.join() ===
        texts
          .map((text) => JSON.stringify(text))
          .toSorted()
          .join(),
      `exactly ${texts.join(", ")} in the list of device ${d}`,
      found,
    )
  }
const [HERE, THERE] = [0, 1]
const [TIME, NOTE] = [2, 3]
/** The title of the first event of a script, as `add` writes it, and of the second one. */
const here = "personalEvent title 1"
const there = "personalEvent title 4"
const move = (d: number, n: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n,
  to,
})

/**
 * Another phone deleted the task, so device 0 offers "old" and device 1 "asked". Device 1
 * brings its text back, and has not sent it.
 */
const offersTwoTexts: readonly Action[] = [
  typeTask(0, "old"),
  sync(0),
  sync(1),
  remove(2, 1),
  sync(2),
  sync(0),
  typeTask(1, "asked"),
  sync(1),
  bringBackText(1, "asked"),
]
const twoEvents: readonly Action[] = [
  add(0),
  add(0),
  add(0, 1),
  sync(0),
  sync(1),
  sync(2),
]
const isMovedThere: readonly Action[] = [
  bringBackText(0, "old"),
  move(0, 0, THERE),
  sync(0),
]
const moved = (...end: readonly Action[]): readonly Action[] => [
  ...twoEvents,
  ...offersTwoTexts,
  ...isMovedThere,
  ...end,
]
/** The account took "old" first, and device 1 never heard the answer about "asked". */
const answerLost = (
  kinds: readonly [number, number] | readonly [number],
  ...end: readonly Action[]
) => {
  const kind = kinds.length - 1
  const write = (d: number, value: string) => ({ ...type(d, value), kind })
  return script(kinds, 0, [
    add(0),
    ...(kind === 1 ? [add(0, kind)] : []),
    sync(0),
    sync(1),
    write(0, "old"),
    sync(0),
    remove(1, kind),
    sync(1),
    write(0, "asked"),
    sync(0),
    bringBack(1),
    sync(1),
    bringBackText(0, "asked"),
    step(0, "loseAnswer"),
    ...end,
  ])
}
/** The student closed this line, or it closed by itself. It still says the text. */
const closedLine =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const found = devices[d]?.offers ?? []
    demand(
      found.some(({ closed, fields }) => closed && fields["text"] === text),
      `a closed line with ${text} on device ${d}`,
      found,
    )
  }
/**
 * Three devices offer "asked", device 2 has brought the task back as "other", and device 1
 * brought "asked" back beside it. The task beside goes to the event that device 0 deletes,
 * and leaves it with another text before device 0 has said so.
 */
const leavesAgain = (
  asks: readonly Action[],
  ...beside: readonly Action[]
): readonly Action[] => [
  ...twoEvents,
  typeTask(0, "asked"),
  sync(0),
  remove(2, 1),
  sync(2),
  sync(1),
  sync(0),
  ...asks,
  bringBack(2),
  typeTask(2, "other"),
  sync(2),
  sync(1),
  { a: "restoreOffer", d: 1, n: 0, text: "asked", closed: true },
  ...beside,
  move(1, 1, THERE),
  sync(1),
  removeDuring(0, 0, THERE),
  move(1, 1, HERE),
  { ...typeTask(1, "final"), n: 1 },
  sync(1),
  sync(0),
]
/** The account keeps the title and the hour of "old", and has no note yet. */
const noteOnly = (...rewrites: readonly Action[]): readonly Action[] => [
  add(0),
  sync(0),
  sync(1),
  type(0, "old"),
  sync(0),
  remove(1),
  sync(1),
  type(0, "asked"),
  type(0, "secret", NOTE),
  sync(0),
  bringBack(1),
  sync(1),
  bringBackText(0, "asked"),
  ...rewrites,
  step(0, "loseAnswer"),
  sync(1),
  remove(1),
  sync(1),
  sync(0),
]
const three = { devices: 3 }
const tasks = [EVENT, TASK] as const

export const GONE_WITH_EVENT: readonly Case[] = [
  define(
    "gone with its event: a task loses its text, and this device deletes the event where another one moved it",
    script(tasks, 0, moved(remove(1, 0, THERE), sync(1)), three),
    { check: lists(1, "asked", there, "old") },
  ),
  define(
    "gone with its event: the same, and the answer comes in several pages",
    script(tasks, 0, moved(remove(1, 0, THERE), sync(1)), {
      ...three,
      page: 1,
    }),
    { check: lists(1, "asked", there, "old") },
  ),
  define(
    "gone with its event: the same, and the event is deleted during the request",
    script(tasks, 0, moved(removeDuring(1, 0, THERE), sync(1)), three),
    { check: lists(1, "asked", there, "old") },
  ),
  // Without the hand of the script: a series takes the task along to the date that was
  // changed before, because the one that had it is deleted.
  define(
    "gone with its event: a task goes to another date of a series, and that date is deleted elsewhere",
    script(
      tasks,
      0,
      [
        plain,
        task(0, first, "first text"),
        save(0, first, 0, weekly),
        save(0, second, "this", { title: "Match" }),
        sync(0),
        sync(1),
        sync(2),
        ...offersTwoTexts,
        removeDate(0, first, "this"),
        bringBackText(0, "old"),
        save(0, third, "this", { title: "Yoga" }),
        sync(0),
        removeDate(1, second, "this"),
        sync(1),
      ],
      three,
    ),
    { check: lists(1, "asked", "Match", "old") },
  ),
  // Only one of them has another text in the account.
  define(
    "gone with its event: one of two tasks loses its text, and has a line of its own",
    script(
      tasks,
      0,
      [
        add(0),
        add(0),
        add(0, 1),
        add(0, 1),
        move(0, 1, THERE),
        { ...typeTask(0, "beside"), n: 1 },
        sync(0),
        sync(1),
        sync(2),
        ...offersTwoTexts,
        bringBackText(0, "old"),
        move(0, 1, THERE),
        sync(0),
        remove(1, 0, THERE),
        sync(1),
      ],
      three,
    ),
    { check: lists(1, "asked", there, "beside", "old") },
  ),
  // What stays as it was: these had their one line before.
  define(
    "gone with its event: a text that the student rewrote has no line, and the new one has",
    script(
      tasks,
      0,
      moved(typeTask(1, "mine"), remove(1, 0, THERE), sync(1)),
      three,
    ),
    { check: lists(1, there, "mine") },
  ),
  define(
    "gone with its event: a text that the student rewrote has no line, when the event is deleted during the request",
    script(
      tasks,
      0,
      moved(typeTask(1, "mine"), removeDuring(1, 0, THERE), sync(1)),
      three,
    ),
    { check: lists(1, there, "mine") },
  ),
  define(
    "gone with its event: a text that the student deleted has no line",
    script(
      tasks,
      0,
      moved(remove(1, 1), removeDuring(1, 0, THERE), sync(1)),
      three,
    ),
    { check: lists(1, "old") },
  ),
  define(
    "gone with its event: another device deletes the event, and the text has its line",
    script(
      tasks,
      0,
      moved(sync(2), remove(2, 0, THERE), sync(2), sync(1)),
      three,
    ),
    { check: lists(1, "asked") },
  ),
  // Refused first, so it still waits when the deletion offers it by itself.
  define(
    "gone with its event: a text that the full account refused has one line only",
    script(
      tasks,
      0,
      [
        ...twoEvents,
        ...offersTwoTexts,
        { a: "fillAccounts", isFull: true },
        sync(1),
        { a: "fillAccounts", isFull: false },
        ...isMovedThere,
        remove(1, 0, THERE),
        sync(1),
      ],
      three,
    ),
    { check: lists(1, "asked", there, "old") },
  ),
  // The task never was in the account: it receives a marker, which has its place there.
  define(
    "gone with its event: a task added to an event that is deleted elsewhere, in a full account",
    script(tasks, 0, [
      add(0),
      sync(0),
      sync(1),
      remove(0),
      sync(0),
      { a: "fillAccounts", isFull: true },
      add(1, 1),
      typeTask(1, "asked"),
      sync(1),
    ]),
    { check: lists(1, here, "asked") },
  ),
  // The deletion comes with the answer, and says nothing of the text that lost.
  define(
    "gone with its event: the account kept another text, the answer is lost, and the event is deleted",
    answerLost(tasks, remove(1, 0, HERE), sync(1), sync(0)),
    { check: lists(0, "asked") },
  ),
  define(
    "gone with its event: the account kept another text, the answer is lost, and the item itself is deleted",
    answerLost([EVENT], remove(1), sync(1), sync(0)),
    { check: lists(0, "asked") },
  ),
  define(
    "gone with its event: the answer is lost, and the student rewrote the text before the item is deleted",
    answerLost([EVENT], type(0, "mine"), remove(1), sync(1), sync(0)),
    { check: lists(0, "mine") },
  ),
  // The item shows its old text here until its event is gone. The text that the account has
  // is in the list already, and is on no screen.
  define(
    "gone with its event: the text in the list comes back on another event, and that event is deleted",
    script(
      tasks,
      0,
      [
        add(0),
        add(0),
        add(0, 1),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        typeTask(0, "old"),
        { ...typeTask(0, "beside"), n: 1 },
        sync(0),
        remove(2, 0, HERE),
        sync(2),
        sync(0),
        sync(1),
        bringBack(1),
        typeTask(1, "asked"),
        step(1),
        sync(0),
        typeTask(1, "old"),
        move(1, 0, HERE),
        sync(1),
        removeDuring(0, 0, HERE),
      ],
      { ...three, page: 2 },
    ),
    { check: lists(0, there, "old") },
  ),
  // The text beside is the same one, and only the account has it there.
  define(
    "gone with its event: the same text is beside it on the deleted event, and leaves that event with another text",
    script(tasks, 0, leavesAgain([bringBackText(0, "asked")]), three),
    { check: closedLine(0, "asked") },
  ),
  define(
    "gone with its event: the same, and this device shows another text beside it",
    script(
      tasks,
      0,
      leavesAgain(
        [
          { a: "fillAccounts", isFull: true },
          bringBackText(0, "asked"),
          sync(0),
          { a: "fillAccounts", isFull: false },
        ],
        { ...typeTask(1, "mine"), n: 1 },
        sync(1),
        step(0),
        { ...typeTask(1, "asked"), n: 1 },
      ),
      three,
    ),
    { check: lists(0, "asked") },
  ),
  // The answer names the fields that the account did not take.
  define(
    "gone with its event: the account took the note only, the answer is lost, and the item is deleted",
    script([EVENT], 0, noteOnly()),
    { check: lists(0, "asked") },
  ),
  define(
    "gone with its event: the account took the note, the student rewrote the rest, and the item is deleted",
    script(
      [EVENT],
      0,
      noteOnly(type(0, "mine"), {
        a: "edit",
        d: 0,
        kind: 0,
        n: 0,
        field: TIME,
      }),
    ),
    { check: lists(0) },
  ),
  define(
    "gone with its event: another event has the same title, and the one that lost has a line with its note",
    script(
      [EVENT],
      0,
      [
        add(0),
        add(0),
        sync(0),
        sync(1),
        sync(2),
        type(0, "old"),
        type(0, "secret", NOTE),
        sync(0),
        remove(1),
        sync(1),
        type(0, "asked"),
        sync(0),
        bringBack(1),
        sync(1),
        sync(2),
        bringBackText(0, "asked"),
        step(0, "loseAnswer"),
        { ...type(1, "changed"), n: 1 },
        type(1, "asked"),
        sync(1),
        remove(2),
        remove(2),
        sync(2),
        sync(0),
      ],
      three,
    ),
    { check: lists(0, "asked", "asked", "changed") },
  ),
  define(
    "gone with its event: the account took the text, another device rewrote it, and a third one deleted it",
    script(
      tasks,
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        typeTask(0, "asked"),
        sync(0),
        remove(1, 1),
        sync(1),
        sync(0),
        bringBack(0),
        step(0, "loseAnswer"),
        sync(1),
        sync(2),
        typeTask(1, "renamed"),
        sync(1),
        remove(2, 1),
        sync(2),
        sync(0),
      ],
      three,
    ),
    { check: lists(0, "renamed") },
  ),
  // An old backup: both phones send one change, and the account answers for the first.
  define(
    "gone with its event: a copy of the phone rewrote the text before this one sent it",
    script([EVENT], 0, [
      add(0),
      sync(0),
      sync(1),
      remove(1),
      sync(1),
      type(0, "asked"),
      sync(0),
      bringBack(0),
      { a: "clone", d: 0 },
      type(2, "mine"),
      sync(2),
      sync(0),
    ]),
    { check: lists(0, "asked") },
  ),
]
