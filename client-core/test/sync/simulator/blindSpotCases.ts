import {
  add,
  addAgain,
  backUpServer,
  BOTH_COPIES,
  bringBack,
  CALENDAR,
  type Case,
  calendarColor,
  calendarName,
  clear,
  clock,
  clone,
  color,
  define,
  EVENT,
  exam,
  loseCalendar,
  note,
  remove,
  removeDuring,
  restoreServer,
  script,
  slow,
  signIn,
  step,
  SUBJECT,
  sync,
  TASK,
  title,
  type,
  typeDuringAnswer,
  upgrade,
  wait,
  MARK,
  edit,
} from "./cases"
import {
  creationOfCopy,
  creationWent,
  cut,
  cutBeforeTheEdit,
  KEEP_NEWER,
} from "./cutCreationCases"
import {
  COPY_CHANGES_ITS_MIND,
  NEXT_ONE_OPEN,
  STILL_SIGNED_IN,
  TYPED_AFTER_WIPE,
} from "./joiningCases"
import { LAST_STAYS } from "./lostAnswerCases"
import { makeRefused } from "./judge"
import { deletedUnsent, fullForTask, typeTask } from "./lineCases"
import { lastHours } from "./lineEndCases"
import { againThenBack } from "./refusedCalendarCases"
import {
  emptyNote,
  joinsChanged,
  otherColor,
  typedOverLast,
  typedOverLastTwice,
  typedWhileBroughtBack,
} from "./restoredLineCases"
import type { Action } from "./script"

// Faults that the judge once let pass, each with the bug that shows it. These
// scripts have no check of their own: the rules of the judge must find the bug.

type BlindSpot = { readonly bug: string; readonly one: Case }
const spot = (bug: string, ...defined: Parameters<typeof define>) => ({
  bug,
  one: define(...defined),
})

const DAY = 1440
/** Of a calendar. */
const visible = 1
const three = { devices: 3 }
const signedOut = { signedIn: false }
const signOut = (
  d: number,
  mode: "keep" | "remove" = "remove",
  isOnline = false,
): Action => ({
  a: "signOut",
  d,
  mode,
  ...(isOnline && { online: true }),
})
const putBack = (d: number): Action => ({ a: "putBack", d })
const onSecond = (action: Action) => ({ ...action, n: 1 }) as Action
/** Device 1 types while a request of device 0 is on its way, for 5 minutes. */
const typedMeanwhile: Action = {
  a: "slow",
  d: 0,
  e: 1,
  minutes: 5,
  kind: 0,
  n: 0,
  field: 0,
  fate: "ok",
}

const VALUES: readonly BlindSpot[] = [
  spot(
    "noIdsNoClock",
    "blind spot: a value sent twice replaces a later one, after a restore",
    script([EVENT], 1, [
      remove(0),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      type(0, "A"),
      step(0, "loseAnswer"),
      sync(1),
      type(1, "B"),
      sync(1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restoredItem"] },
  ),
  spot(
    "noIdsNoClock",
    "blind spot: a value sent twice replaces a later one, after the server forgot its ids",
    script([EVENT], 1, [
      type(0, "A"),
      { a: "forget" },
      step(0, "loseAnswer"),
      sync(1),
      type(1, "B"),
      sync(1),
      clock(0, 9),
      sync(0),
    ]),
  ),
  spot(
    "firstWins",
    "blind spot: a slow request does not excuse the wrong order of two others",
    script([EVENT], 2, [
      typedMeanwhile,
      onSecond(type(0, "earlier")),
      onSecond(type(1, "later")),
      sync(0),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "nameOfFirst",
    "blind spot: a name that the account has is lost with the removal of the other copy",
    script([CALENDAR], 0, [
      add(0),
      type(0, "first", calendarName),
      sync(0),
      add(1),
      step(1, "loseAnswer"),
      type(1, "renamed", calendarName),
      clone(1),
      sync(1),
      sync(0),
      remove(2),
      sync(2),
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "newRefused",
    "blind spot: the server refuses a new item that is right",
    script([EVENT], 0, [add(0), sync(0)]),
  ),
]

const OFFERED: readonly BlindSpot[] = [
  spot(
    "ownText",
    "blind spot: a text is deleted after the clock of its device changed",
    script([EVENT], 1, [
      type(0, "my essay"),
      clock(0, 1),
      remove(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "ownText",
    "blind spot: a text never sent is deleted, and its device comes back after 31 days",
    script([EVENT], 1, [
      type(0, "mine"),
      remove(1),
      sync(1),
      wait(31 * 24),
      sync(0),
    ]),
  ),
  spot(
    "ownText",
    "blind spot: a note typed before its account started again is deleted there",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        signIn(0),
        add(0),
        sync(0),
        signIn(1),
        sync(1),
        restoreServer,
        type(1, "never offered", note),
        signIn(0),
        sync(0),
        signIn(1),
        remove(0),
        sync(0),
        sync(1),
      ],
      signedOut,
    ),
  ),
  spot(
    "takenTextReplaced",
    "blind spot: a restore took the last text, and the others offer the one before it",
    script(
      [EVENT],
      1,
      [
        type(1, "old"),
        sync(1),
        sync(0),
        sync(2),
        backUpServer,
        type(0, "mine"),
        sync(0),
        restoreServer,
        type(1, "other note", note),
        sync(1),
        remove(2),
        sync(2),
        sync(0),
      ],
      three,
    ),
  ),
]

const LEFT: readonly BlindSpot[] = [
  spot(
    "unreadLeft",
    "blind spot: a device that heard of a restore signs out, and another change waits",
    script([EVENT], 2, [
      type(0, "synced"),
      sync(0),
      restoreServer,
      step(0),
      onSecond(type(0, "second")),
      signOut(0),
    ]),
    { accepts: ["removed"] },
  ),
  spot(
    "unreadForgotten",
    "blind spot: a device that heard of a restore signs out, then takes its earlier data",
    script(
      [EVENT],
      0,
      [
        add(1),
        signIn(1),
        sync(1),
        add(0),
        signIn(0),
        sync(0),
        backUpServer,
        type(0, "synced"),
        sync(0),
        restoreServer,
        step(0),
        add(0),
        signOut(0, "keep"),
        putBack(0),
      ],
      signedOut,
    ),
    { accepts: ["removed"] },
  ),
  spot(
    "offersUntold",
    "blind spot: the last device that offers a text of the account signs out",
    script([EVENT], 1, [
      type(0, "sent text"),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      signOut(1),
      sync(2),
      signOut(0, "remove", true),
    ]),
  ),
  spot(
    "unreadDeletion",
    "blind spot: a deletion waits after a restore, and its device signs out",
    script([EVENT], 2, [
      type(0, "before"),
      sync(0),
      sync(1),
      restoreServer,
      step(1),
      remove(1),
      onSecond(type(1, "other")),
      signOut(1),
    ]),
    { accepts: ["removed"] },
  ),
]

const RESTORED: readonly BlindSpot[] = [
  spot(
    "noRepair",
    "blind spot: a device with the value of the backup signs in after a restore",
    script([EVENT], 1, [
      signOut(1, "keep"),
      type(0, "v2"),
      sync(0),
      restoreServer,
      signIn(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "noRepair",
    "blind spot: the only device with the last value was signed out during the restore",
    script([EVENT], 1, [
      type(0, "v2"),
      sync(0),
      signOut(0, "keep"),
      restoreServer,
      signIn(0),
      sync(0),
    ]),
  ),
  spot(
    "noteNotRepaired",
    "blind spot: two devices give values back, and one has the note of the backup",
    script([EVENT], 1, [
      type(0, "note 1", note),
      sync(0),
      sync(1),
      backUpServer,
      type(0, "title 2"),
      sync(0),
      sync(1),
      type(0, "note 2", note),
      sync(0),
      restoreServer,
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "clearedReturns",
    "blind spot: a note was cleared before the backup",
    script([EVENT], 1, [
      type(0, "old", note),
      sync(0),
      clear(0, note),
      sync(0),
      sync(1),
      backUpServer,
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "allSentBack",
    "blind spot: a device gives back a value that the backup has too",
    script([EVENT], 1, [
      backUpServer,
      type(0, "other field", note),
      sync(0),
      sync(1),
      type(1, "B"),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
]

/**
 * D02, loss 5 is about a value that reaches the account after the joining. The
 * account had this color before, so nothing excuses the loss of the other one.
 */
const BROUGHT: readonly BlindSpot[] = [
  spot(
    "colorReturns",
    "blind spot: a joining brings the color of a calendar that was added again",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
      ],
      signedOut,
    ),
  ),
]

/** Seed 707513. Two tabs share one storage, which saves one thing at a time. */
const TABS: readonly BlindSpot[] = [
  spot(
    "tabsTogether",
    "blind spot: an event is deleted here while two tabs save",
    script([EVENT], 2, [
      onSecond(remove(0)),
      restoreServer,
      {
        a: "tabs",
        d: 0,
        fates: ["loseAnswer", "loseAnswer"],
        busy: { before: 1, kind: 0, n: 0, field: 0 },
      },
    ]),
  ),
]

const FILLED: readonly BlindSpot[] = [
  spot(
    "noteEmptied",
    "blind spot: a note that a joining brought is emptied by another edit",
    script(
      [SUBJECT],
      0,
      [
        add(0),
        type(0, "my joined note", note),
        signIn(0),
        sync(0),
        type(0, "new title"),
        sync(0),
      ],
      signedOut,
    ),
  ),
]

const BROUGHT_AFTER_RESTORE: readonly BlindSpot[] = [
  spot(
    "colorReturns",
    "blind spot: a restore from before the joining took nothing of that calendar",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        backUpServer,
        restoreServer,
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
      ],
      signedOut,
    ),
  ),
  spot(
    "colorReturns",
    "blind spot: a restore comes after the joining",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
        backUpServer,
        restoreServer,
      ],
      signedOut,
    ),
  ),
  spot(
    "colorReturns",
    "blind spot: a joining brings a color to an account that was started again",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        backUpServer,
        signIn(0),
        sync(0),
        signIn(1),
        sync(1),
        restoreServer,
        signIn(0),
        type(0, "#111111", calendarColor),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
      ],
      signedOut,
    ),
  ),
  spot(
    "colorReturns",
    "blind spot: the calendar removed before had come back with a restore",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        backUpServer,
        remove(0),
        sync(0),
        restoreServer,
        sync(0),
        remove(0),
        add(0),
        sync(0),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
      ],
      signedOut,
    ),
  ),
]

const LINES: readonly BlindSpot[] = [
  spot(
    "closedLineDropped",
    "blind spot: a text is brought back, and a closed line goes away",
    script([EVENT], 2, [
      type(0, "open text"),
      remove(1),
      sync(1),
      sync(0),
      onSecond(type(0, "secret closed")),
      onSecond(remove(1)),
      sync(1),
      sync(0),
      { a: "closeOffer", d: 0, n: 1 },
      { a: "restoreOffer", d: 0, n: 0 },
      sync(0),
      sync(1),
    ]),
  ),
]

const CALENDARS: readonly BlindSpot[] = [
  spot(
    "removalLast",
    "blind spot: a new copy of a calendar goes before the removal of the older one",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(1),
        sync(1),
        ...BOTH_COPIES,
        step(0),
        remove(0, 0, 1),
        sync(0),
        sync(1),
      ],
      { page: 1 },
    ),
    { accepts: ["duplicate"] },
  ),
  spot(
    "removalFollows",
    "blind spot: a calendar came back once, and goes away with another one",
    script([CALENDAR], 0, [
      add(0),
      sync(0),
      backUpServer,
      remove(0),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      { a: "wipe", d: 1 },
      add(1),
      step(1, "loseAnswer"),
      remove(1),
      sync(1),
      sync(0),
    ]),
    { accepts: ["restoredItem"] },
  ),
  spot(
    "signedOutRemoval",
    "blind spot: a calendar is removed on a device that is signed out",
    script([CALENDAR], 0, [
      add(0),
      sync(0),
      signOut(0, "keep"),
      remove(0),
      signIn(0),
      sync(0),
    ]),
    { accepts: ["signedOut"] },
  ),
  spot(
    "mergedIntoRemoved",
    "blind spot: a copy of a calendar arrives after the removal of the other one",
    script([CALENDAR], 0, [
      add(0),
      sync(0),
      backUpServer,
      add(1),
      type(1, "K", calendarName),
      step(1, "loseAnswer"),
      restoreServer,
      sync(0),
      remove(0),
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "removalSentAgain",
    "blind spot: a removal of before the restore takes the new calendar away",
    script([CALENDAR], 1, [
      remove(1),
      sync(1),
      remove(0),
      add(0),
      type(0, "new", calendarName),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { accepts: ["restoredCalendar"] },
  ),
  spot(
    "colorNotMerged",
    "blind spot: the calendar of the backup has no color, and the new one loses its own",
    script([CALENDAR], 1, [
      remove(0),
      add(0),
      backUpServer,
      type(0, "#111111", calendarColor),
      type(0, null, calendarColor),
      type(0, "#222222", calendarColor),
      sync(0),
      restoreServer,
      sync(0),
    ]),
    { accepts: ["restoredCalendar"] },
  ),
  spot(
    "linkNotRestored",
    "blind spot: the calendars of the backup come back without their links",
    script([CALENDAR], 1, [restoreServer, sync(0), sync(1)]),
  ),
  // No other calendar went into the one that was removed.
  spot(
    "restoreForgetsRemoval",
    "blind spot: a calendar is removed, then a restore, and it comes back",
    script([CALENDAR], 1, [remove(0), restoreServer], { devices: 1 }),
  ),
]

const GIVEN_BACK: readonly BlindSpot[] = [
  spot(
    "emptyNoteRepaired",
    "blind spot: another device never had the note that a restore took",
    script([EVENT], 1, [
      backUpServer,
      type(0, "title 2"),
      sync(0),
      sync(1),
      type(0, "note 2", note),
      sync(0),
      restoreServer,
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "emptyNoteRepaired",
    "blind spot: a device signs in after a restore, and never had the note",
    script([EVENT], 1, [
      backUpServer,
      type(0, "title 2"),
      sync(0),
      sync(1),
      signOut(1, "keep"),
      type(0, "note 2", note),
      sync(0),
      restoreServer,
      signIn(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "lastRepairWins",
    "blind spot: a device signs in with the value of the backup, after the repair",
    script([EVENT], 1, [
      type(0, "v1"),
      type(0, "d1", note),
      sync(0),
      sync(1),
      backUpServer,
      type(0, "d2", note),
      sync(0),
      sync(1),
      signOut(1, "keep"),
      type(0, "v2"),
      sync(0),
      restoreServer,
      sync(0),
      signIn(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "noIdsNoClock",
    "blind spot: an item came back with a first restore, and a second one follows",
    script([EVENT], 1, [
      remove(0),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      type(0, "A"),
      step(0, "loseAnswer"),
      sync(1),
      type(1, "B"),
      sync(1),
      backUpServer,
      restoreServer,
      sync(1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restoredItem"] },
  ),
  spot(
    "emptyNoteRepaired",
    "blind spot: a calendar came back with a first restore, and a second one takes its color",
    script([CALENDAR], 1, [
      remove(0),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      backUpServer,
      type(0, "#654321", calendarColor),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { accepts: ["restoredItem"] },
  ),
  spot(
    "erasedNotKept",
    "blind spot: a device signs out of an erased account, then takes its earlier data",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        add(1),
        signIn(1),
        sync(1),
        add(0),
        signIn(0),
        sync(0),
        type(0, "synced before erase"),
        sync(0),
        restoreServer,
        sync(0),
        signOut(0, "keep"),
        putBack(0),
      ],
      signedOut,
    ),
  ),
  spot(
    "forgottenEmptied",
    "blind spot: the server knows neither the account of a device, nor the next one",
    STILL_SIGNED_IN,
  ),
  spot(
    "forgottenWithoutEdits",
    "blind spot: the server knows only the next account of a device",
    NEXT_ONE_OPEN,
    // D02, 5: the device joins that account at the end, which has another title.
    { accepts: ["joined"] },
  ),
  ...["forgottenEmptied", "forgottenWithoutEdits", "emptiedTakesAll"].map(
    (bug) =>
      spot(
        bug,
        `blind spot: ${bug}, on a device whose tables were emptied`,
        TYPED_AFTER_WIPE,
      ),
  ),
  spot(
    "takenTextReplaced",
    "blind spot: a text had won with a changed clock before a restore took it",
    script(
      [EVENT],
      1,
      [
        type(1, "earlier"),
        sync(1),
        sync(0),
        backUpServer,
        type(0, "later"),
        clock(0, 1),
        sync(0),
        restoreServer,
        type(1, "other note", note),
        sync(1),
        remove(2),
        sync(2),
        sync(0),
      ],
      three,
    ),
  ),
  spot(
    "absent",
    "blind spot: only a signed-out device holds an event that a restore took",
    script([EVENT], 0, [
      backUpServer,
      add(0),
      type(0, "only on keep"),
      sync(0),
      signOut(0, "keep"),
      restoreServer,
      signIn(0),
      sync(0),
    ]),
  ),
  spot(
    "waitingDeletionDropped",
    "blind spot: the backup of a phone holds a deletion that waits, and a restore follows",
    script([EVENT], 1, [
      remove(0),
      { a: "backUp", d: 0 },
      sync(0),
      { a: "fromBackup", d: 0 },
      restoreServer,
      sync(2),
      sync(0),
    ]),
  ),
  spot(
    "unreadDeletion",
    "blind spot: a deletion waits, and the restore took its item until another device syncs",
    script([EVENT], 1, [
      add(0),
      sync(0),
      sync(1),
      restoreServer,
      step(1),
      onSecond(remove(1)),
      type(1, "other"),
      signOut(1),
      sync(0),
    ]),
    { accepts: ["removed"] },
  ),
  spot(
    "noRepair",
    "blind spot: an older value waited during a restore, and never leaves its device",
    script([EVENT], 1, [
      type(0, "A"),
      sync(0),
      sync(1),
      backUpServer,
      type(1, "X"),
      type(1, "A"),
      signOut(1, "keep"),
      type(0, "B"),
      sync(0),
      restoreServer,
      signIn(1),
      signOut(1),
      sync(0),
    ]),
  ),
  spot(
    "oneEditOnly",
    "blind spot: an earlier value of a field had its answer when the server forgot its ids",
    script([EVENT], 1, [
      type(0, "A"),
      sync(0),
      sync(1),
      type(0, "B"),
      { a: "forget" },
      clock(0, 10),
      signOut(0),
      type(1, "C"),
      sync(1),
    ]),
  ),
]

/** Hidden by an excuse for something else, found by the second reading of #871. */
const TOO_WIDE: readonly BlindSpot[] = [
  spot(
    // The server still knows the creation, so the edit goes with its own time.
    "firstWins",
    "blind spot: the answer to a creation is lost, the clock changes, and an edit wins",
    script([EVENT], 0, [
      add(1),
      clock(1, -DAY),
      step(1, "loseAnswer"),
      sync(0),
      type(1, "earlier"),
      type(0, "later"),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "firstWins",
    "blind spot: the answer to a new link is lost, the clock changes, and an edit wins",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      clock(0, -720),
      step(0, "loseAnswer"),
      sync(1),
      edit(0, visible),
      edit(1, visible),
      edit(1, visible),
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    // The device had its answer, so the restore does not send the link again.
    "oneEditOnly",
    "blind spot: a new link with a wrong time was sent before a restore, and an edit wins",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      backUpServer,
      clock(0, -720),
      sync(0),
      sync(1),
      restoreServer,
      edit(0, visible),
      sync(0),
      sync(1),
      edit(1, visible),
      sync(1),
    ]),
  ),
  spot(
    "oneEditOnly",
    "blind spot: a creation with a wrong time was sent before a restore, and an edit wins",
    script([EVENT], 0, [
      backUpServer,
      add(1),
      clock(1, -DAY),
      sync(1),
      restoreServer,
      type(1, "v2"),
      sync(1),
      sync(0),
      type(0, "v3"),
      sync(0),
    ]),
  ),
  spot(
    // Device 0 typed its own "yes" after the first backup, and gives it back.
    "noRepair",
    "blind spot: two devices type the same yes, and the one that has not heard keeps silent",
    script([MARK], 1, [
      type(1, "no", 0),
      sync(1),
      sync(0),
      backUpServer,
      type(0, "yes", 0),
      sync(0),
      type(1, "yes", 0),
      { ...restoreServer, back: 1 },
      sync(1),
      { ...restoreServer, back: 0 },
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "descriptionEmptied",
    "blind spot: a description that another device gave back is emptied, and one device is refused",
    script([EVENT], 0, [
      add(0),
      sync(0),
      sync(1),
      type(0, "my note", note),
      sync(0),
      sync(1),
      { a: "tooLong", d: 0, n: 0 },
      restoreServer,
      sync(0),
      sync(1),
      type(1, "new title"),
      sync(1),
    ]),
  ),
]

/** An older backup takes the link away, and the newer one gives it back. */
const linkBack: readonly Action[] = [
  backUpServer,
  loseCalendar,
  addAgain(0),
  sync(0),
  backUpServer,
  { a: "restoreServer", back: 1 },
  restoreServer,
]

/** The older of two links arrives last. Device 1 was first, so its calendar stays. */
const LINKS: readonly BlindSpot[] = [
  spot(
    "secondLinkWins",
    "blind spot: a living calendar gives way to the older link of another device",
    script([CALENDAR], 1, [
      loseCalendar,
      addAgain(0),
      addAgain(1),
      sync(1),
      sync(0),
    ]),
  ),
  // The backup has the first link, and the second one was right to replace it.
  spot(
    "ignoresEveryLink",
    "blind spot: a restore brings the first link back, and the second one is ignored",
    script(
      [CALENDAR],
      1,
      [
        loseCalendar,
        addAgain(0),
        backUpServer,
        sync(0),
        restoreServer,
        sync(0),
      ],
      { devices: 1 },
    ),
  ),
  spot(
    "ignoresEveryLink",
    "blind spot: the first link comes from another account, and the second one is ignored",
    script(
      [CALENDAR],
      1,
      [
        backUpServer,
        signOut(0, "keep"),
        signIn(0, 1),
        sync(0),
        loseCalendar,
        addAgain(0),
        backUpServer,
        sync(0),
        restoreServer,
        sync(0),
      ],
      { devices: 1, accounts: 2 },
    ),
  ),
  // The calendar is lost a second time, and the restore brings it back.
  spot(
    "ignoresEveryLink",
    "blind spot: a restore brings the calendar of a link back, and the link is ignored",
    script(
      [CALENDAR],
      1,
      [
        loseCalendar,
        addAgain(0),
        sync(0),
        backUpServer,
        loseCalendar,
        restoreServer,
        sync(0),
      ],
      { devices: 1 },
    ),
  ),
  spot(
    "ignoresEveryLink",
    "blind spot: a second restore gives the link back, and the link is ignored",
    script([CALENDAR], 1, [...linkBack, sync(0)], { devices: 1 }),
  ),
  // Between the two restores, the calendar of the link was gone too.
  spot(
    "ignoresEveryLink",
    "blind spot: a link waits during two restores, and it is ignored",
    script(
      [CALENDAR],
      1,
      [
        backUpServer,
        loseCalendar,
        addAgain(0),
        backUpServer,
        { a: "restoreServer", back: 1 },
        restoreServer,
        sync(0),
      ],
      { devices: 1 },
    ),
  ),
  spot(
    "renameLosesLink",
    "blind spot: a second restore gives the link back, and a new name loses it",
    script(
      [CALENDAR],
      1,
      [...linkBack, sync(0), type(0, "typed later", calendarName), sync(0)],
      { devices: 1 },
    ),
  ),
  spot(
    "ignoresEveryLink",
    "blind spot: a link that the server lost is back after a restore, and the next one is ignored",
    againThenBack(addAgain(1), sync(1), sync(0)),
  ),
  spot(
    "refusesLivingCalendar",
    "blind spot: the server refuses a calendar that it has",
    script([CALENDAR], 0, [add(0), sync(0)], { devices: 1 }),
  ),
]

const AFTER_SECOND_READING: readonly BlindSpot[] = [
  spot(
    "lastRepairWins",
    "blind spot: another device gave the value back, and one that signs in replaces it",
    script(
      [EVENT],
      1,
      [
        type(0, "v1"),
        sync(0),
        sync(1),
        sync(2),
        backUpServer,
        type(0, "d2", note),
        sync(0),
        sync(1),
        sync(2),
        signOut(2, "keep"),
        type(0, "v2"),
        sync(0),
        sync(1),
        signOut(0),
        restoreServer,
        sync(1),
        signIn(2),
        sync(2),
      ],
      three,
    ),
  ),
  spot(
    "descriptionEmptied",
    "blind spot: a description that is back is emptied, and its event was deleted elsewhere",
    script(
      [EVENT],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        type(0, "kept", note),
        sync(0),
        signIn(1),
        sync(1),
        restoreServer,
        remove(0),
        signIn(1),
        sync(1),
        type(1, "new title"),
        sync(1),
        signIn(0),
      ],
      signedOut,
    ),
    { accepts: ["restoredItem"] },
  ),
  spot(
    "takenNoteReturns",
    "blind spot: a note that a restore took comes from nowhere, and beats one that is brought",
    script(
      [SUBJECT],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        backUpServer,
        type(0, "taken", note),
        sync(0),
        restoreServer,
        signOut(0),
        add(1),
        type(1, "brought", note),
        signIn(1),
        sync(1),
      ],
      signedOut,
    ),
  ),
  spot(
    "colorReturns",
    "blind spot: an old color beats one that is brought, and another account has it",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        add(2),
        type(2, "#111111", calendarColor),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        signIn(2, 1),
        sync(2),
        sync(1),
      ],
      { accounts: 2, ...three, ...signedOut },
    ),
  ),
  spot(
    "neverSetIsCleared",
    "blind spot: a color never set empties one that is brought, and an older calendar had none",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        clear(0, calendarColor),
        remove(0),
        add(0),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        signIn(0),
        sync(0),
        sync(1),
      ],
      signedOut,
    ),
    { accepts: ["overtaken"] },
  ),
  spot(
    "neverSetIsCleared",
    "blind spot: a note never set empties one that is brought, and another account had none",
    script(
      [SUBJECT],
      0,
      [
        add(0),
        type(0, "first", note),
        clear(0, note),
        signIn(0, 1),
        sync(0),
        signOut(0),
        add(0),
        add(1),
        type(1, "brought", note),
        signIn(1),
        signIn(0),
        sync(0),
        sync(1),
      ],
      { accounts: 2, ...signedOut },
    ),
    { accepts: ["overtaken"] },
  ),
  spot(
    "absent",
    "blind spot: an event deleted while signed out is not given back after a restore",
    script([EVENT], 0, [
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      signOut(0, "keep"),
      remove(0),
      restoreServer,
      signIn(0),
      sync(0),
      sync(1),
    ]),
    { accepts: ["signedOut"] },
  ),
  spot(
    "absent",
    "blind spot: the same, and it is deleted after the restore",
    script([EVENT], 0, [
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      signOut(0, "keep"),
      restoreServer,
      remove(0),
      signIn(0),
      sync(0),
      sync(1),
    ]),
    { accepts: ["signedOut"] },
  ),
  // The words of D02, losses 2 and 3.
  spot(
    "alsoServer",
    "blind spot: a copy sends a value replaced before it was sent, within 180 days",
    script(
      [EVENT],
      1,
      [type(0, "A"), clone(0), type(0, "B"), sync(0), clock(1, -60)],
      {
        devices: 1,
      },
    ),
  ),
  spot(
    "noIds",
    "blind spot: the answer to a creation is lost, the clock changes, and it goes again",
    script([SUBJECT], 0, [
      add(1),
      clock(1, -DAY),
      step(1, "loseAnswer"),
      type(1, "earlier"),
      sync(0),
      type(0, "later"),
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    // The backup has "Z", typed after "A": "A" does not win over what replaces it.
    "repairBeforeAll",
    "blind spot: after a restore, an edit older than the backup wins over a later value",
    script([EVENT], 1, [
      type(1, "A"),
      type(0, "Z"),
      sync(0),
      backUpServer,
      type(0, "B"),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
]

/** From the third reading. */
const AFTER_THIRD_READING: readonly BlindSpot[] = [
  // What a joining brings has no time, so no clock changes it (D02, loss 5).
  spot(
    "firstWins",
    "blind spot: a joining brings a calendar, its clock changes, and a name typed after it wins",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        signIn(0),
        clock(0, -DAY),
        type(0, "earlier", calendarName),
        signIn(1),
        add(1),
        type(1, "later", calendarName),
        sync(0),
        sync(1),
      ],
      { signedIn: false },
    ),
  ),
  spot(
    "firstWins",
    "blind spot: a joining brings a note of another account, its clock changes, and an edit wins",
    script(
      [SUBJECT],
      0,
      [
        add(0),
        type(0, "from account 1", note),
        signIn(0, 1),
        sync(0),
        { a: "signOut", d: 0, mode: "keep" },
        signIn(0, 0),
        clock(0, -DAY),
        type(0, "earlier", note),
        signIn(1, 0),
        add(1),
        type(1, "later", note),
        sync(0),
        sync(1),
      ],
      { accounts: 2, signedIn: false },
    ),
  ),
  // A backup made after the mistake holds it, and explains nothing (D02, loss 3).
  spot(
    "colorReturns",
    "blind spot: an old color beats one that is brought, and a later backup has it",
    script(
      [CALENDAR],
      0,
      [
        restoreServer,
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
        backUpServer,
        restoreServer,
      ],
      { signedIn: false },
    ),
  ),
  spot(
    "takenNoteReturns",
    "blind spot: a note that a restore took beats one that is brought, and a later backup has it",
    script(
      [SUBJECT],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        backUpServer,
        type(0, "taken", note),
        sync(0),
        restoreServer,
        { a: "signOut", d: 0, mode: "remove" },
        add(1),
        type(1, "brought", note),
        signIn(1),
        sync(1),
        backUpServer,
        restoreServer,
      ],
      { signedIn: false },
    ),
  ),
  // The two ways around the script above about "Z" and "A" (D02, loss 3).
  spot(
    "repairBeforeAll",
    "blind spot: the same, and the answer to the older edit was lost before the restore",
    script([EVENT], 1, [
      type(1, "A"),
      type(0, "Z"),
      sync(0),
      backUpServer,
      type(0, "B"),
      sync(0),
      step(1, "loseAnswer"),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "repairBeforeAll",
    "blind spot: the same, and a clock changes once everything is sent",
    script([EVENT], 1, [
      type(1, "A"),
      type(0, "Z"),
      sync(0),
      backUpServer,
      type(0, "B"),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      clock(1, -60),
    ]),
  ),
]

/** The creation took "older" to the account, and the edit itself still waits. */
const olderByCreation = [
  add(1),
  sync(1),
  add(0),
  type(0, "older"),
  step(0),
] as const
const onePerPage = { page: 1 }
// Close to the losses of a creation and an edit that go in two requests (D02, 2 (b)
// and the rare case of a copied phone). Each one lacks a single condition.
const CUT: readonly BlindSpot[] = [
  spot(
    "noIds",
    "blind spot: a text is replaced once the edit has arrived too, and the edit goes again",
    script(
      [EVENT],
      0,
      [
        ...olderByCreation,
        clock(0, -300),
        step(0, "loseAnswer"),
        sync(1),
        onSecond(type(1, "newer")),
        sync(1),
        sync(0),
      ],
      onePerPage,
    ),
  ),
  spot(
    "noIds",
    "blind spot: a clock changes once the edit has arrived, and the edit goes again",
    script(
      [EVENT],
      0,
      [
        ...olderByCreation,
        step(1),
        onSecond(type(1, "newer")),
        sync(1),
        step(0, "loseAnswer"),
        clock(0, -300),
        sync(0),
      ],
      cut,
    ),
  ),
  spot(
    "noIds",
    "blind spot: an edit of an event that the account had goes again, with another clock",
    script(
      [EVENT],
      1,
      [
        type(0, "older"),
        clock(0, -300),
        step(0, "loseAnswer"),
        sync(1),
        type(1, "newer"),
        sync(1),
        sync(0),
      ],
      onePerPage,
    ),
  ),
  spot(
    "alsoServer",
    "blind spot: a phone replaces its own text, and its copy with another clock sends the first one",
    script(
      [EVENT],
      0,
      [
        ...olderByCreation,
        clone(0),
        type(0, "own"),
        sync(0),
        sync(1),
        clock(2, -300),
        sync(2),
      ],
      onePerPage,
    ),
  ),
  spot(
    "creationSawAll",
    "blind spot: the edit of the copy has arrived too, and only the copy offers its text",
    cutBeforeTheEdit(step(2), edit(2, 2), remove(0), sync(0)),
  ),
  spot(
    "ownText",
    "blind spot: only the copy can offer its text, and it says nothing",
    cutBeforeTheEdit(remove(0), sync(0)),
  ),
  ...Object.entries(KEEP_NEWER).map(([name, actions]) =>
    spot(
      "lastArrivalWins",
      `blind spot: a creation went before its edit, and is replaced on another device: ${name}`,
      script([EVENT], 0, [...creationWent, ...actions], cut),
    ),
  ),
  spot(
    "nothingSeen",
    "blind spot: a creation went before its edit, and a device that read both changes the text, then its clock",
    script(
      [EVENT],
      0,
      [
        ...creationWent,
        step(1),
        sync(0),
        sync(1),
        type(1, "newer"),
        clock(1, 300),
        sync(1),
      ],
      cut,
    ),
  ),
  spot(
    "noIds",
    "blind spot: a creation and its edit went in one request, with another clock, and go again",
    script([EVENT], 0, [
      add(0),
      type(0, "older"),
      clock(0, -300),
      step(0, "loseAnswer"),
      sync(1),
      type(1, "newer"),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "noIds",
    "blind spot: a phone is lost before its edit goes, and its copy sends the creation it knows",
    creationOfCopy({ a: "wipe", d: 0 }, sync(2)),
  ),
  spot(
    "lastArrivalWins",
    "blind spot: a copy sends a creation whose id is forgotten, after the edit of the first phone",
    creationOfCopy({ a: "forget" }, sync(0), sync(2)),
  ),
  spot(
    "lastArrivalWins",
    "blind spot: a clock changes once the text is accepted, and a copy sends the text before after 180 days",
    script(
      [EVENT],
      1,
      [
        type(0, "typed first"),
        clone(0),
        type(0, "typed last"),
        sync(0),
        clock(0, 60),
        sync(0),
        { a: "forget" },
      ],
      { devices: 1 },
    ),
  ),
]

/** A restore takes the calendar away, and two devices add it again. */
const addedAgainByBoth = (...more: readonly Action[]) =>
  script([CALENDAR], 0, [
    backUpServer,
    add(0),
    sync(0),
    sync(1),
    restoreServer,
    addAgain(1),
    ...more,
    sync(1),
    sync(0),
  ])
const tooLong = type(0, makeRefused(1))
/** After the review of the second repairs of the engine. */
const REFUSED_CREATIONS: readonly BlindSpot[] = [
  spot(
    "correctionStuck",
    "blind spot: a link waits behind a name that the student has corrected",
    addedAgainByBoth(
      tooLong,
      addAgain(0),
      sync(0),
      type(0, "corrected"),
      sync(0),
    ),
  ),
  spot(
    "linkUnknown",
    "blind spot: a good link is refused once, with no refused value beside it",
    addedAgainByBoth(addAgain(0), sync(0)),
  ),
  ...(
    [
      ["calendar", CALENDAR],
      ["event", EVENT],
    ] as const
  ).map(([name, kind]) =>
    spot(
      "refusedHoldsAll",
      `blind spot: a new ${name} has a refused title, and the account has a newer value beside it`,
      script([kind], 0, [
        add(0),
        backUpServer,
        sync(0),
        sync(1),
        tooLong,
        sync(0),
        restoreServer,
        sync(0),
        sync(1),
        edit(1, 1),
        edit(1, 2),
        sync(1),
        sync(0),
      ]),
      { accepts: ["refused"] },
    ),
  ),
]

/** Close to a slow request that wins (D02, 2): here the text typed last stands. */
const deletedMeanwhile = (minutes: number) =>
  script([EVENT], 1, [
    type(1, "A"),
    wait(1),
    type(0, "B"),
    sync(0),
    { ...removeDuring(1), minutes },
    sync(1),
    sync(0),
  ])
const NOT_SLOW_ENOUGH = [0, 5].flatMap((minutes) =>
  ["discarded", "lastArrivalWins"].map((bug) =>
    spot(
      bug,
      `blind spot: an event is deleted while an earlier text is ${minutes} minutes on its way: ${bug}`,
      deletedMeanwhile(minutes),
    ),
  ),
)

/**
 * The answer has no room to say that the request was slow (D02, 2). The later text
 * is typed an hour after the other one, so no delay explains that it goes.
 */
const TYPED_AN_HOUR_LATER = [0, 5].flatMap((minutes) =>
  ["firstWins", "firstArrivalStays"].map((bug) =>
    spot(
      bug,
      `blind spot: a request arrives twice after ${minutes} minutes, an hour before the later text: ${bug}`,
      script(
        [EVENT],
        1,
        [
          type(0, "A"),
          wait(1),
          add(1),
          sync(1),
          // The edit has no room beside the creation, and goes again.
          step(0),
          { ...typedMeanwhile, minutes, fate: "twice" },
          sync(1),
        ],
        { page: 1 },
      ),
      { order: 1 },
    ),
  ),
)

/** Each one lacks a reason, or the 180 days (D02, 2 (a)). */
const LOST_ANSWERS = Object.entries(LAST_STAYS).map(([name, [bug, played]]) =>
  spot(bug, `blind spot: an answer is lost: ${name}`, played),
)

/** The "no" of device 1 is typed last, whatever the copy said before (D02, 5). */
const AFTER_THE_COPY = ["firstWins", "firstArrivalStays"].map((bug) =>
  spot(
    bug,
    `blind spot: a copy says yes, no and yes before the last no: ${bug}`,
    COPY_CHANGES_ITS_MIND.before,
  ),
)

/** The value that wins takes nothing over from a change that the server refused. */
const CLOCK_OF_NOBODY = [
  spot(
    "firstWins",
    "blind spot: the wrong clock of a copy is on a text that the account had replaced",
    script([EVENT], 1, [
      type(0, "A"),
      clone(0),
      type(0, "B"),
      sync(0),
      type(1, "C"),
      clock(2, -300),
      sync(2),
      sync(1),
    ]),
  ),
  spot(
    "firstWins",
    "blind spot: the wrong clock is on the same text in another account",
    script(
      [SUBJECT],
      0,
      [
        add(0),
        signIn(0, 0),
        type(0, "A"),
        sync(0),
        signIn(1, 0),
        sync(1),
        add(2),
        signIn(2, 1),
        type(2, "A"),
        clock(2, -300),
        type(0, "B"),
        sync(0),
        type(1, "C"),
        sync(2),
        sync(1),
      ],
      { ...three, accounts: 2, ...signedOut },
    ),
  ),
]

/** The device had its answer, or the later text had arrived: no id is forgotten. */
const NOT_FORGOTTEN = [
  spot(
    "noRaise",
    "blind spot: a copy sends the earlier text again after its answer, before the 180 days",
    script(
      [EVENT],
      1,
      [
        type(0, "A"),
        clone(0),
        typeDuringAnswer(0, "B"),
        step(1, "loseAnswer"),
        clock(0, 60),
        { a: "forget" },
        sync(0),
      ],
      { devices: 1 },
    ),
  ),
  spot(
    "noRaise",
    "blind spot: the earlier text arrives again after its answer, before the 180 days",
    script(
      [EVENT],
      1,
      [
        type(0, "A"),
        typeDuringAnswer(0, "B"),
        { a: "replay", n: 0 },
        clock(0, 60),
        { a: "forget" },
      ],
      { devices: 1 },
    ),
  ),
  spot(
    "firstArrivalStays",
    "blind spot: a clock changes after the text that a copy sends in time",
    script(
      [EVENT],
      1,
      [
        type(0, "A"),
        step(0, "loseAnswer"),
        type(0, "B"),
        clone(0),
        type(0, "C"),
        clock(0, 60),
        { a: "forget" },
        sync(1),
        sync(0),
      ],
      { devices: 1 },
    ),
  ),
  spot(
    "answeredAgain",
    "blind spot: a device sends a text again that it had the answer for",
    script(
      [EVENT],
      1,
      [
        type(1, "A"),
        clone(1),
        signOut(2, "keep"),
        sync(1),
        type(0, "B"),
        sync(0),
        { a: "forget" },
        upgrade(1),
        clock(1, -300),
        sync(1),
      ],
      { oldApp: true },
    ),
  ),
]

/** The copy of a device comes after the 180 days: the server forgets nothing then. */
const NOT_FORGOTTEN_AGAIN = [
  spot(
    "lastArrivalWins",
    "blind spot: a copy is made after the 180 days, and a slow request arrives again",
    script(
      [EVENT],
      1,
      [
        { a: "forget" },
        type(1, "A"),
        typeDuringAnswer(1, "B"),
        typeDuringAnswer(0, "A"),
        clone(1),
        { a: "replay", n: 1 },
      ],
      { devices: 2 },
    ),
  ),
]

/** Only an edit goes in two messages, not what the new item had from the start. */
const NEVER_EDITED = [
  spot(
    "allFields",
    "blind spot: a slow request brings again what the new item had",
    script([EVENT], 1, [type(0, "A"), slow(0, 1, 10, color, "twice")]),
  ),
]

/** The edit itself came with its creation, in one request: nothing waits for it. */
const SENT_AT_ONCE = [
  spot(
    "newId",
    "blind spot: a copy sends a new item and its edit again, under other ids",
    script(
      [EVENT],
      0,
      [
        add(1),
        type(1, "yes", exam),
        clone(1),
        step(2),
        type(2, "no", exam),
        clock(2, 60),
      ],
      { devices: 2 },
    ),
  ),
]

/** The account had this value, and nobody typed it again: it wins by no clock. */
const NOT_TYPED_AGAIN = [
  spot(
    "allFields",
    "blind spot: a tick brings back the text that another one replaced, before a deletion",
    script(
      [EVENT],
      1,
      [
        type(0, "yes", exam),
        typeDuringAnswer(1, "A"),
        clock(1, 60),
        sync(1),
        remove(2),
      ],
      { devices: 3 },
    ),
  ),
]

/** What a device gives back has no time: no other value looks later than it. */
const NO_TIME_TO_COMPARE = ["firstWins", "firstArrivalStays"].map((bug) =>
  spot(
    bug,
    `blind spot: an item that a joining brought is edited after its id is forgotten: ${bug}`,
    script(
      [SUBJECT],
      0,
      [
        add(0),
        type(0, "A"),
        signIn(0),
        step(0, "loseAnswer"),
        { a: "forget" },
        type(0, "B"),
        sync(0),
      ],
      signedOut,
    ),
  ),
)

/** What a device has received is what it was sent, not what it says itself. */
const NOT_AS_FAR_AS_IT_WAS = [
  spot(
    "positionStays",
    "blind spot: another device reads all again before it types, with a wrong clock",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "older"),
        step(0),
        step(1),
        sync(0),
        upgrade(1),
        step(1),
        type(1, "newer"),
        clock(1, 300),
        sync(1),
      ],
      { isCut: true, oldApp: true },
    ),
  ),
]

/** The server knows the change already, so it compares no time (D02, 2). */
const NOT_SLOW = ["firstWins", "firstArrivalStays"].map((bug) =>
  spot(
    bug,
    `blind spot: a request arrives again much later, and was not slow: ${bug}`,
    script([EVENT], 1, [
      type(0, "earlier"),
      type(1, "later"),
      sync(0),
      { a: "replay", n: 0 },
    ]),
  ),
)

/** Nobody typed what a device gives back: it wins over nothing (D02, 3). */
const GIVEN_BACK_WINS = [
  spot(
    "zero",
    "blind spot: a copy gives back the older text of an item that was created again",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        add(0),
        type(0, "A"),
        sync(0),
        clone(0),
        restoreServer,
        type(0, "B"),
        step(0),
        step(0),
        step(0),
        signOut(0),
        sync(2),
      ],
      { isCut: true },
    ),
  ),
  spot(
    "olderGivenBack",
    "blind spot: a text of before the backup replaces it, and the last one is not offered",
    script([EVENT], 1, [
      type(1, "A"),
      sync(1),
      type(0, "Z"),
      sync(0),
      backUpServer,
      type(0, "B"),
      clock(0, -300),
      sync(0),
      restoreServer,
      sync(1),
      remove(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "firstArrivalStays",
    "blind spot: a slow request gives a text back, and another one waits",
    script([EVENT], 1, [
      backUpServer,
      type(0, "A"),
      sync(0),
      wait(0.05),
      type(1, "B"),
      restoreServer,
      step(0),
      step(0),
      { ...typedMeanwhile, minutes: 10, field: color },
      sync(1),
    ]),
  ),
  spot(
    "firstArrivalStays",
    "blind spot: a slow request that arrives twice gives a text back, and another one waits",
    script(
      [EVENT],
      1,
      [
        backUpServer,
        type(0, "A"),
        sync(0),
        wait(0.05),
        type(1, "B"),
        restoreServer,
        add(2),
        sync(2),
        step(0),
        step(0),
        step(0),
        { ...typedMeanwhile, e: 2, minutes: 10, field: color, fate: "twice" },
        sync(1),
      ],
      { ...three, page: 1 },
    ),
  ),
]

/** The line of a text that was brought back, which is in no list. */
const GONE_ACCOUNT: readonly Action[] = [
  add(0),
  signIn(0),
  sync(0),
  signIn(1),
  type(0, "Dentist"),
  sync(0),
  remove(1),
  sync(1),
  sync(0),
]
const RESTORED_LINES: readonly BlindSpot[] = [
  spot(
    "restoredKeptForOthers",
    "blind spot: the items are damaged, and the line goes to another student",
    script(
      [TASK],
      0,
      [
        ...GONE_ACCOUNT,
        restoreServer,
        bringBack(0),
        { a: "wipe", d: 0 },
        add(0),
        signOut(0, "keep"),
        signIn(0, 1, "doNotAdd"),
      ],
      { accounts: 2, ...signedOut },
    ),
  ),
  spot(
    "restoredKeptForOthers",
    "blind spot: another student has the same event, and gets the line too",
    script(
      [EVENT],
      0,
      [
        ...GONE_ACCOUNT,
        restoreServer,
        signOut(1, "keep"),
        { a: "undo", d: 1 },
        type(1, "Dentist"),
        signIn(1, 1, "add"),
        sync(1),
        bringBack(0),
        add(0),
        signOut(0, "keep"),
        signIn(0, 1, "doNotAdd"),
      ],
      { accounts: 2, ...signedOut },
    ),
  ),
  spot(
    "sessionEndTakesRestored",
    "blind spot: a text is lost here, and another device had deleted it before",
    script(
      [TASK],
      0,
      [
        ...GONE_ACCOUNT,
        bringBack(1),
        sync(1),
        remove(1),
        sync(1),
        restoreServer,
        bringBack(0),
        wait(31 * 24),
        { a: "signOut", d: 0, mode: "ended" },
        signIn(0),
      ],
      signedOut,
    ),
    { accepts: ["restoredItem"] },
  ),
  spot(
    // Seed 20492 of the lines, with one text for the event and its task.
    "orphanTaskForgotten",
    // The real server leaves the change that has no room, so this is for the model only.
    "blind spot: a task goes with its event, which has the same text",
    script(
      [EVENT, TASK],
      1,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        typeTask(0, "v1"),
        sync(0),
        remove(1, 1),
        sync(1),
        remove(1),
        step(2),
        type(2, "a note", note),
        { ...type(0, "v1 of the event"), n: 2 },
        sync(0),
        sync(1),
        onSecond(bringBack(2)),
        bringBack(1),
        bringBack(1, 2),
        typeTask(2, "v1 of the event"),
      ],
      { ...three, page: 2, isSpread: true },
    ),
  ),
]

/** The line may go with the join, but not without a word about what differs. */
const JOINED_LINES: readonly BlindSpot[] = [
  { name: "another color", changes: otherColor },
  { name: "an emptied note", changes: emptyNote },
].flatMap(({ name, changes }) => {
  const one = joinsChanged(changes)
  const older = joinsChanged(changes, { hasOlderCopy: true })
  return [
    spot("joinUnsaid", `blind spot: ${name}, and no screen says it`, one),
    spot("copyForgotten", `blind spot: ${name}, and no copy has it`, one),
    spot("joinUnsaid", `blind spot: ${name}, an older copy, no word`, older),
    spot("erasedUnsaid", `blind spot: ${name} is erased without a word`, older),
  ]
})

/** A line that moves stays in the list where the student left it. */
const MOVED_LINES: readonly BlindSpot[] = [
  spot(
    "closedLineHidden",
    "blind spot: a joining moves a closed line, and hides it",
    script(
      [EVENT],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        signIn(1),
        type(0, "typed and closed"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        { a: "closeOffer", d: 0, n: 0 },
        restoreServer,
        signIn(0),
        sync(0),
      ],
      signedOut,
    ),
    { accepts: ["restore"] },
  ),
  spot(
    "openLineClosed",
    "blind spot: a full download moves an open line, and closes it",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "typed and still open"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        signOut(0, "keep"),
        signIn(0),
        sync(0),
      ],
      { page: 10 },
    ),
  ),
]

/** The one that typed first has its text in an open line, with the id of that text. */
const BESIDE_WHAT_IS_BACK = [
  ["besideHidden", "in no list"],
  ["besideOtherText", "with the text that is back"],
  ["besideWithoutLast", "without the last text of the account"],
].map(([bug = "", how]) =>
  spot(
    bug,
    `blind spot: a text typed while its event was brought back is in a line ${how}`,
    typedWhileBroughtBack("typed first", "typed last"),
  ),
)

/** The same, but device 2 had received the last text of the account, and typed over it. */
const BESIDE_LAST = [
  ["besideHidden", "in no list"],
  ["besideOtherText", "with the text that is back"],
  ["besideClosed", "that is closed"],
  ["besideOtherItem", "with the id of another item"],
].map(([bug = "", how]) =>
  spot(
    bug,
    `blind spot: a text typed over the last one of the account is in a line ${how}`,
    typedOverLast,
  ),
)

const CLOSED_BEFORE = spot(
  "besideClosed",
  "blind spot: the student closed a line with the same id, before a restore of the server",
  typedOverLastTwice,
)

/** `calendar_not_found` is only for a link whose calendar the server lost (D05). */
const NOT_FOUND = [
  spot(
    "eventWithoutCalendar",
    "blind spot: a new event is refused for a calendar",
    script([EVENT], 0, [add(0), sync(0)]),
  ),
  spot(
    "wrongLink",
    "blind spot: a link of nobody is refused",
    script([CALENDAR], 0, [add(0), sync(0)]),
  ),
  spot(
    "refusalStays",
    "blind spot: another device added the refused calendar again",
    script([CALENDAR], 0, [
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      loseCalendar,
      restoreServer,
      sync(0),
      addAgain(1),
      sync(1),
      sync(0),
    ]),
  ),
]

/** One restore takes a calendar, and the next one brings it back (D02, 3). */
const BACK_AFTER_TWO_RESTORES = [
  spot(
    "ignoresEveryLink",
    "blind spot: two restores after the lost answer about a link",
    script([CALENDAR], 1, [
      backUpServer,
      loseCalendar,
      sync(0),
      addAgain(0),
      backUpServer,
      step(0, "loseAnswer"),
      { a: "restoreServer", back: 1 },
      restoreServer,
      sync(0),
    ]),
  ),
  spot(
    "retryLosesLink",
    "blind spot: two restores, and a refused calendar is renamed",
    script([CALENDAR], 0, [
      backUpServer,
      add(0),
      loseCalendar,
      addAgain(0),
      backUpServer,
      { a: "restoreServer", back: 1 },
      sync(0),
      restoreServer,
      type(0, "edited", calendarName),
      sync(0),
    ]),
  ),
]

/** The account has the refused calendar, and the server lost it once more. */
const REFUSED_THEN_LOST = spot(
  "refusalStays",
  "blind spot: another device added the refused calendar again, and its calendar is gone too",
  script([CALENDAR], 0, [
    backUpServer,
    add(0),
    sync(0),
    sync(1),
    loseCalendar,
    restoreServer,
    sync(0),
    addAgain(1),
    sync(1),
    loseCalendar,
    sync(0),
  ]),
)

/**
 * An empty backup, then one with "first": the device that typed "last" gives nothing
 * back, and "first" stays (D02, 3). A deletion that another device made before comes.
 */
const deletedAfterNewerBackup = (
  copies: readonly Action[],
  ...syncs: readonly Action[]
) =>
  script([EVENT], 0, [
    backUpServer,
    add(0),
    type(0, "first"),
    sync(0),
    sync(1),
    backUpServer,
    remove(1),
    { a: "restoreServer", back: 1 },
    type(0, "last"),
    ...copies,
    sync(0),
    restoreServer,
    ...syncs,
  ])
const DELETED_AFTER_NEWER_BACKUP: readonly BlindSpot[] = [
  spot(
    "silentAfterTwoRestores",
    "blind spot: the deletion comes before the device has compared with the newer backup",
    deletedAfterNewerBackup([], sync(1), sync(0)),
  ),
  // The copy never compared with the empty backup, and still shows "last" then.
  spot(
    "silentInComparison",
    "blind spot: the deletion comes while only a copied phone still shows the text",
    deletedAfterNewerBackup([clone(0)], sync(0), sync(1), sync(2), sync(0)),
  ),
]

/** Its link is refused for a good reason, and the name behind it for none. */
const NAME_OF_A_LOST_CALENDAR = spot(
  "shortNameRefused",
  "blind spot: the name of a calendar that the server lost before it was sent",
  script([CALENDAR], 0, [add(0), loseCalendar, type(0, "short"), sync(0)]),
)

/**
 * The first restore takes away the link of a calendar that was added again, and the
 * second one brings it back: a whole comparison starts while it waits.
 */
const LINK_OF_TWO_RESTORES = spot(
  "ownLinkDropped",
  "blind spot: a link waits through two restores, and the second one brings it back",
  script([CALENDAR], 1, [
    loseCalendar,
    sync(0),
    backUpServer,
    addAgain(0),
    backUpServer,
    { a: "restoreServer", back: 1 },
    step(0),
    restoreServer,
    type(0, "edited", calendarName),
    sync(0),
    type(0, "again", calendarName),
    sync(0),
  ]),
)

/** Its event is gone, and the line of that event has the earlier text only. */
const NOTHING_IS_BACK = spot(
  "earlierTextOnly",
  "blind spot: a second deletion, and the line of the event keeps the text of the first",
  script(
    [EVENT, TASK],
    2,
    [
      typeTask(2, "typed first"),
      sync(2),
      backUpServer,
      remove(0),
      sync(0),
      sync(2),
      restoreServer,
      sync(0),
      sync(1),
      sync(2),
      typeTask(0, "typed last"),
      sync(0),
      sync(2),
      remove(1),
      sync(1),
      sync(0),
      sync(2),
    ],
    three,
  ),
)

/** An edit answered `older` wrote nothing: its clock and its delay count for nothing (D02, 2). */
const ANSWERED_OLDER = [
  spot(
    "firstWins",
    "blind spot: the wrong clock of an edit that the server refused",
    script([EVENT], 1, [
      type(0, "A"),
      clone(0),
      type(0, "B"),
      sync(0),
      type(0, "A"),
      sync(0),
      type(0, "D"),
      type(1, "E"),
      wait(1),
      clock(2, -300),
      sync(2),
      sync(0),
      sync(1),
    ]),
  ),
  ...["firstWins", "firstArrivalStays"].map((bug) =>
    spot(
      bug,
      `blind spot: the slow request of an edit that the server refused: ${bug}`,
      script([EVENT], 1, [
        type(0, "A"),
        clone(0),
        type(0, "B"),
        sync(0),
        type(0, "A"),
        sync(0),
        wait(0.05),
        type(1, "C"),
        slow(2, 1, 10, color),
        sync(1),
      ]),
    ),
  ),
]

/** After a restore a device gives back what it had the answer for, without a time (D02, 3). */
const GIVEN_BACK_WITHOUT_A_CLOCK = [
  spot(
    "firstArrivalStays",
    "blind spot: the clock changes after the answer, and a restore follows",
    script([EVENT], 1, [
      backUpServer,
      type(0, "B"),
      sync(0),
      type(1, "C"),
      clock(0, -300),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "firstArrivalStays",
    "blind spot: sent with a wrong clock, and given back after a restore",
    script([EVENT], 1, [
      backUpServer,
      type(0, "B"),
      clock(0, -300),
      sync(0),
      type(1, "C"),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "firstArrivalStays",
    "blind spot: a copy with a wrong clock never had the value that is given back",
    script([EVENT], 1, [
      backUpServer,
      type(0, "A"),
      clone(0),
      type(0, "B"),
      type(1, "C"),
      wait(1),
      clock(2, -300),
      sync(2),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
]

/** A text that the student replaced offline never left, so the account never took it. */
const NEVER_LEFT = [
  spot(
    "allFields",
    "blind spot: a tick brings the text of another device, typed here before and never sent",
    script(
      [EVENT],
      1,
      [
        type(2, "init"),
        type(2, "tmp"),
        sync(2),
        type(0, "init"),
        sync(0),
        sync(2),
        sync(1),
        type(2, "yes", exam),
        type(1, "A"),
        clock(1, 60),
        sync(1),
        sync(2),
        remove(0),
      ],
      { devices: 3 },
    ),
  ),
]

/** Device 1 brings a task back in its event, types there, sends it and deletes both. */
const typedInTheirTask = (...before: readonly Action[]) => typedAndSent(before)
const typedAndSent = (before: readonly Action[], ...after: readonly Action[]) =>
  script([EVENT, TASK], 2, [
    typeTask(0, "9"),
    sync(0),
    remove(1, 1),
    sync(1),
    sync(0),
    { a: "closeOffer", d: 1, n: 0 },
    { a: "restoreOffer", d: 1, n: 0, closed: true },
    remove(0),
    bringBack(0),
    ...before,
    typeTask(1, "10"),
    sync(1),
    sync(0),
    ...after,
    remove(1),
  ])

/** Only the text that went with the event counts for nothing. */
const AFTER_ITS_DELETION = [
  spot(
    "lastArrivalWins",
    "blind spot: a task is deleted here with its event, comes back from another device, and is typed again",
    deletedUnsent(
      sync(0),
      sync(1),
      typeTask(0, "a"),
      wait(1),
      typeTask(1, "11"),
      sync(1),
      sync(0),
    ),
  ),
  spot(
    "textNotSent",
    "blind spot: a task is deleted here with its event, after a sync that did not send its text",
    typedInTheirTask(),
  ),
  spot(
    "textNotSent",
    "blind spot: the same, and another text is typed over it before the deletion",
    typedAndSent([], typeTask(1, "11")),
  ),
  spot(
    "textNotSent",
    "blind spot: the same, and the account refuses the title of the event",
    typedInTheirTask(type(1, makeRefused(1))),
  ),
  spot(
    "textNotSent",
    "blind spot: a full account refused a task, and has room when its text is typed again",
    fullForTask(typeTask(1, "11"), sync(1)),
  ),
  spot(
    // Seed 972101233 of the lines. The device hears that the event is gone, and then it
    // comes back with the task. `movedToDeletedCases.ts` has both in one page.
    "orphanWithoutText",
    "blind spot: two texts are typed offline in a task that comes back, and its event goes",
    script(
      [EVENT, TASK],
      1,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        remove(1, 1),
        sync(1),
        typeTask(0, "a"),
        sync(0),
        typeTask(2, "b"),
        sync(2),
        remove(0),
        onSecond(type(2, "c")),
        bringBack(2),
        sync(0),
        bringBack(0),
        typeTask(2, "d"),
        typeTask(2, "e"),
        step(2),
      ],
      { devices: 3, page: 2 },
    ),
  ),
]

/** A line has all of its 30 days. */
const THIRTY_DAYS = [
  spot(
    "lineEndsEarly",
    "blind spot: a line has a few hours left, and a value of it waits elsewhere",
    lastHours(708),
  ),
]

/**
 * Seed 552000647 the other way round. Device 2 has a line with its own text from before
 * the restore. `synced`: it also read the last text before the deletion.
 */
const besideOlderLine = (...synced: readonly Action[]) =>
  script(
    [EVENT, TASK],
    2,
    [
      backUpServer,
      typeTask(0, "v0"),
      sync(0),
      typeTask(2, "typed first"),
      remove(1),
      sync(1),
      bringBack(1),
      sync(1),
      sync(2),
      restoreServer,
      sync(0),
      sync(1),
      sync(2),
      typeTask(0, "typed last"),
      sync(0),
      ...synced,
      { a: "delete", d: 1, kind: 0, n: 1 },
      sync(1),
      sync(0),
      sync(2),
    ],
    three,
  )
const HAD_ANOTHER_LINE = [
  spot(
    "earlierTextOnly",
    "blind spot: a line stands beside the task that is back, and does not show the last text",
    besideOlderLine(sync(2)),
  ),
  spot(
    "earlierTextOnly",
    "blind spot: a line from before a deletion, on a device that never had the last text",
    besideOlderLine(),
  ),
]

/** A row that waited for one creation does not speak for the next one. */
const ADDED_AGAIN_LATER = spot(
  "incompleteSpeaks",
  "blind spot: a name that only waited hides the newer one of a calendar added again",
  script(
    [CALENDAR],
    1,
    [
      backUpServer,
      add(0, 0, 1),
      sync(0),
      sync(1),
      type(1, "cal0 edit", calendarName),
      sync(1),
      onSecond(type(0, "A", calendarName)),
      step(0),
      onSecond(type(1, "B", calendarName)),
      onSecond(loseCalendar),
      { a: "addAgain", d: 0, n: 1, name: "C" },
      restoreServer,
      sync(0),
      addAgain(1, 1),
      sync(1),
      sync(0),
    ],
    { page: 1, isSpread: true },
  ),
)

/** Right after [Restaurer], the screen shows what the line had. */
const COMES_BACK_WHOLE = [
  spot(
    "comesBackWithoutNote",
    "blind spot: the student brings an event back, and its note is not there",
    script([EVENT], 1, [
      type(0, "a note", note),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
    ]),
  ),
  spot(
    "comesBackAlone",
    "blind spot: the student brings a line of three items back, and only the event comes",
    script([EVENT, TASK], 1, [
      add(0, 1),
      typeTask(0, "one"),
      add(0, 1),
      { ...typeTask(0, "two"), n: 1 },
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
    ]),
  ),
  // The task is back already with another text, so its own one stays in the line.
  spot(
    "partHidden",
    "blind spot: a part of a line cannot come back, and no list shows it",
    script([EVENT, TASK], 1, [
      add(0, 1),
      typeTask(0, "one"),
      add(0, 1),
      { ...typeTask(0, "two"), n: 1 },
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      bringBack(0),
      typeTask(0, "one, later"),
      remove(0, 1, 1),
      sync(0),
      sync(1),
      bringBack(1),
    ]),
  ),
]

/**
 * Device 0 deletes an event, with a title of device 2 that it had not received. Then a
 * restore takes both, and device 1 deletes the event of the backup.
 */
const takenWithItsDeletion = (...then: readonly Action[]) =>
  script(
    [EVENT],
    1,
    [
      add(2),
      sync(2),
      sync(0),
      remove(0, 0, 1),
      edit(2, title, 0, 1),
      sync(1),
      step(2),
      sync(0),
      remove(1, 0, 1),
      ...then,
      restoreServer,
    ],
    three,
  )
const TAKEN_WITH_ITS_DELETION = [
  // Device 1 never received that deletion, and has no title to offer. Device 0 has.
  spot(
    "discarded",
    "blind spot: a restore takes a deletion, and a device that received it says nothing",
    takenWithItsDeletion(),
  ),
  spot(
    "forgetsAfterRestore",
    "blind spot: a restore takes a deletion, and a device forgets what it offered",
    takenWithItsDeletion(sync(1)),
    { accepts: ["restoredItem"] },
  ),
  // Only device 2 is left to offer it.
  spot(
    "saysNothingNew",
    "blind spot: a restore takes a deletion, and in the end nobody has the title",
    takenWithItsDeletion(signOut(0)),
  ),
  // Device 0 has it too. But device 2 showed it until that deletion.
  spot(
    "saysNothingNew",
    "blind spot: a restore takes a deletion, and a device that shows the title says nothing",
    takenWithItsDeletion(),
  ),
]

/** The student asks for a text on day 29, and the account says on day 31 that it lost. */
const ASKED_LATE = spot(
  "oldLineTakesNewOne",
  "blind spot: a text was asked for on day 29, and has no line on day 31",
  script(
    [EVENT],
    0,
    [
      add(0),
      sync(0),
      sync(1),
      type(0, "typed"),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      wait(29 * 24),
      bringBack(1),
      sync(1),
      remove(1),
      sync(1),
      bringBack(0),
      wait(2 * 24),
      sync(0),
    ],
    three,
  ),
)

/**
 * The title of the backup was put back, and device 0 is signed out with a change that
 * waits: only a title could win over that one (D02, loss 3), and here it is a note.
 */
const NOTE_WAITS_SIGNED_OUT = spot(
  "noteIsTitle",
  "blind spot: a title of the backup is lost while a note waits on a device that is signed out",
  script([EVENT], 1, [
    type(1, "same"),
    sync(1),
    type(1, "A"),
    sync(1),
    backUpServer,
    signOut(0, "keep"),
    type(1, "between"),
    sync(1),
    type(1, "A"),
    sync(1),
    type(0, "same", note),
    restoreServer,
    signIn(0),
    sync(1),
  ]),
)

export const BLIND_SPOTS: readonly BlindSpot[] = [
  ...VALUES,
  ...OFFERED,
  ...LEFT,
  ...RESTORED,
  ...BROUGHT,
  ...TABS,
  ...FILLED,
  ...BROUGHT_AFTER_RESTORE,
  ...LINES,
  ...CALENDARS,
  ...GIVEN_BACK,
  ...TOO_WIDE,
  ...LINKS,
  ...AFTER_SECOND_READING,
  ...AFTER_THIRD_READING,
  ...CUT,
  ...REFUSED_CREATIONS,
  ...LOST_ANSWERS,
  ...NOT_SLOW_ENOUGH,
  ...TYPED_AN_HOUR_LATER,
  ...AFTER_THE_COPY,
  ...CLOCK_OF_NOBODY,
  ...NOT_FORGOTTEN,
  ...NOT_FORGOTTEN_AGAIN,
  ...NEVER_EDITED,
  ...SENT_AT_ONCE,
  ...NOT_TYPED_AGAIN,
  ...NO_TIME_TO_COMPARE,
  ...NOT_AS_FAR_AS_IT_WAS,
  ...NOT_SLOW,
  ...GIVEN_BACK_WINS,
  ...RESTORED_LINES,
  ...JOINED_LINES,
  ...MOVED_LINES,
  ...BESIDE_WHAT_IS_BACK,
  ...BESIDE_LAST,
  CLOSED_BEFORE,
  NOTHING_IS_BACK,
  ...NOT_FOUND,
  ...BACK_AFTER_TWO_RESTORES,
  REFUSED_THEN_LOST,
  NAME_OF_A_LOST_CALENDAR,
  ...DELETED_AFTER_NEWER_BACKUP,
  LINK_OF_TWO_RESTORES,
  ...ANSWERED_OLDER,
  ...GIVEN_BACK_WITHOUT_A_CLOCK,
  ...NEVER_LEFT,
  ...AFTER_ITS_DELETION,
  ...THIRTY_DAYS,
  ...HAD_ANOTHER_LINE,
  ADDED_AGAIN_LATER,
  ...COMES_BACK_WHOLE,
  ...TAKEN_WITH_ITS_DELETION,
  ASKED_LATE,
  NOTE_WAITS_SIGNED_OUT,
]
export const BLIND_SPOT_CASES = BLIND_SPOTS.map(({ one }) => one)
