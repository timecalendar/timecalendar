import {
  add,
  backUpServer,
  CALENDAR,
  calendarName,
  type Case,
  clock,
  define,
  ends,
  EVENT,
  exam,
  holds,
  MARK,
  note,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  type,
} from "./cases"
import type { Action, Script } from "./script"

// Two devices with different values after a restore of the server: D02, loss 3.
// Both had "A" when the server was backed up.

const devices = (
  actions: readonly Action[],
  more?: Partial<Script>,
  shared = 1,
) => script([EVENT], shared, actions, more)
const kill = (d: number, after: number): Action => ({ a: "kill", d, after })
const start = [type(0, "A"), sync(0), sync(1), backUpServer]

/** The student changed the title, and put the old one back on device 0. */
const putBack = [
  ...start,
  type(0, "B"),
  sync(0),
  sync(1),
  type(0, "A"),
  sync(0),
  restoreServer,
]
/**
 * Device 1 heard of a first restore. The app was killed during the download, at
 * its nth step, and the title was put back before it was opened again.
 */
const killedAt = (after: number) => [
  ...start,
  restoreServer,
  type(0, "B"),
  sync(0),
  step(1),
  kill(1, after),
  sync(1),
  type(0, "A"),
  sync(0),
  restoreServer,
]
const isB = ends("personalEvent", "B")
/** Device 0 names the calendar and signs out. Device 2 is a copy of it. */
const typedAndCopied: readonly Action[] = [
  backUpServer,
  type(0, "typed", calendarName),
  sync(0),
  { a: "signOut", d: 0, mode: "keep", online: true },
  { a: "backUp", d: 0 },
  { a: "fromBackup", d: 0 },
]

/**
 * The account goes back two backups, then forward to the last one. The clock does
 * not say which of two backups is the later one: what each account had does.
 */
const older: Action = { a: "restoreServer", back: 1 }
const seconds = (...actions: readonly Action[]) =>
  devices([
    type(0, "second"),
    sync(0),
    sync(1),
    backUpServer,
    type(0, "late"),
    ...actions,
  ])
const isSecond = ends("personalEvent", "second")
const isLate = ends("personalEvent", "late")

export const RESTORED_VALUES: readonly Case[] = [
  define(
    "restored value: the old one was put back, its device syncs first, and the one in between returns",
    devices([...putBack, sync(0), sync(1)]),
    { accepts: ["restore"], check: isB },
  ),
  define(
    "restored value: the old one was put back, the other device syncs first, and the one in between returns",
    devices([...putBack, sync(1), sync(0)]),
    { accepts: ["restore"], check: isB },
  ),
  define(
    "restored value: a device with the value of the backup syncs first, and the last one stays",
    devices([
      ...start,
      type(0, "another field", note),
      sync(0),
      sync(1),
      type(1, "B"),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { check: isB },
  ),
  define(
    "restored value: the one in between was downloaded, and never shown",
    devices([...killedAt(6), sync(0), sync(1)]),
    { accepts: ["restore"], check: isB },
  ),
  define(
    "restored value: the one in between was downloaded, never shown, and its device syncs first",
    devices([...killedAt(6), sync(1), sync(0)]),
    { accepts: ["restore"], check: isB },
  ),
  define(
    "restored value: the download of the one in between had not ended",
    // Four events: a page of the real server holds more than one of them.
    devices([...killedAt(6), sync(0), sync(1)], { page: 1 }, 4),
    { check: holds("personalEvent", { title: "A" }, {}, {}, {}) },
  ),
  define(
    "restored value: only a download that was never shown has the last one",
    devices([
      ...start,
      restoreServer,
      type(0, "B"),
      sync(0),
      step(1),
      kill(1, 6),
      sync(1),
      { a: "signOut", d: 0, mode: "remove" },
      restoreServer,
      sync(1),
    ]),
    { check: isB },
  ),
  define(
    // Seed 405110. The value of the backup, typed again, is not one that is late.
    "restored value: device 1 put back the one of the backup, and the one of device 0 returns",
    devices([
      type(0, "A"),
      sync(0),
      type(1, "B"),
      type(1, "personalEvent title 1"),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("personalEvent", "A") },
  ),
  define(
    // Seed 301778. Device 1 never had the answer of the server, so its older title
    // goes again as an edit, and the later one comes back without a time.
    "restored value: an older one whose answer was lost goes again, and stays",
    devices([
      ...start,
      type(1, "older"),
      step(1, "loseAnswer"),
      sync(0),
      type(0, "later"),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("personalEvent", "older") },
  ),
  define(
    // Seed 424403. Device 1 gives its title back after the first restore, and the
    // second one comes before that is sent. It is the first to send.
    "restored value: a device still gives the one of the backup back, and goes first",
    devices([
      ...start,
      type(1, "another field", note),
      sync(1),
      restoreServer,
      { a: "signOut", d: 1, mode: "ended" },
      type(0, "B"),
      sync(0),
      signIn(1),
      restoreServer,
      sync(1),
      sync(0),
    ]),
    { accepts: ["restore"], check: ends("personalEvent", "A") },
  ),
  define(
    "restored value: typed before two restores, and sent between them",
    seconds(older, sync(0), older, restoreServer, sync(0), sync(1)),
    { accepts: ["restore"], check: isSecond },
  ),
  define(
    "restored value: typed before two restores, sent between them, and device 1 synced",
    seconds(older, sync(0), older, sync(1), restoreServer, sync(0), sync(1)),
    { accepts: ["restore"], check: isSecond },
  ),
  define(
    "restored value: both devices gave the last one back to the older backup",
    seconds(sync(0), sync(1), older, sync(0), sync(1), older, restoreServer),
    { accepts: ["wrongOrder"], check: isSecond },
  ),
  define(
    "restored value: device 1 heard of the older backup only",
    seconds(sync(0), sync(1), older, sync(0), older, sync(1), restoreServer),
    { accepts: ["wrongOrder"], check: isSecond },
  ),
  define(
    "restored value: device 1 heard of no older backup, and the last one stays",
    seconds(
      sync(0),
      sync(1),
      older,
      sync(0),
      older,
      restoreServer,
      sync(1),
      sync(0),
    ),
    { check: isLate },
  ),
  define(
    "restored value: nobody heard of the older backups, and the last one stays",
    seconds(sync(0), sync(1), older, older, restoreServer),
    { check: isLate },
  ),
  define(
    // Seed 6354835. The last backup was made after the first restore, of an
    // account that had not the last value: by the clock alone it had it.
    "restored value: a backup made after a restore is not later than what it lacks",
    seconds(older, backUpServer, restoreServer, sync(0), sync(1), older),
    { accepts: ["wrongOrder"], check: isSecond },
  ),
  define(
    // Seed 1010469. "For the rest, the value of the newer backup stays": the device
    // gave its title to the older one only, then the deletion of device 1 comes.
    "restored value: a deletion after the newer backup took the place of the last one",
    script([EVENT], 0, [
      backUpServer,
      add(0),
      type(0, "first"),
      sync(0),
      sync(1),
      backUpServer,
      remove(1),
      older,
      type(0, "last"),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      sync(0),
    ]),
    { accepts: ["wrongOrder"] },
  ),
  define(
    // Seed 505332. The account did not receive the title as an edit after the first
    // restore: its device gave it back.
    "restored value: a backup made after its device gave the title back",
    devices([
      backUpServer,
      type(0, "given back"),
      sync(0),
      restoreServer,
      sync(0),
      backUpServer,
      older,
      type(0, "B"),
      sync(0),
      restoreServer,
    ]),
    { accepts: ["wrongOrder"], check: ends("personalEvent", "given back") },
  ),
  define(
    // Seed 60582395: D02, loss 9. Device 1 was signed out by the server before
    // the title was sent. After the restore it joins with the title of the backup,
    // so the account seems whole. Device 0, the only one with the last title, is
    // signed out before it hears of the restore, and says that nothing waits.
    // Two titles were typed before the first sync: the first was never sent, and
    // must not make the second one look like a text that somebody still has.
    "restored value: the only device with it signs out before it hears of the restore",
    devices([
      type(0, "first"),
      type(0, "second"),
      { a: "signOut", d: 1, mode: "ended" },
      sync(0),
      restoreServer,
      signIn(1),
      { a: "signOut", d: 0, mode: "remove" },
    ]),
    {
      accepts: ["unheard"],
      check: ends("personalEvent", "personalEvent title 1"),
    },
  ),
  define(
    // Seed 778578. A restore takes "typed", and only the copy of device 0 could
    // give it back. The student types over it there: the later name waits.
    "restored value: a copy that is signed out types over it, and device 0 is in another account",
    script(
      [CALENDAR],
      1,
      [
        ...typedAndCopied,
        restoreServer,
        signIn(0, 1),
        type(2, "on the copy", calendarName),
        sync(1),
      ],
      { accounts: 2 },
    ),
    {
      accepts: ["notSentYet"],
      check: holds("calendar", { name: "calendar name 1" }),
    },
  ),
  define(
    // Seed 14036466. Device 1 had downloaded "new" when its app was killed in the
    // middle of a sign-in. Nobody saw that page, and the next sign-in asks again.
    "restored value: only a sign-in that never finished had the last one",
    script(
      [EVENT],
      1,
      [
        type(0, "new"),
        sync(0),
        { a: "signOut", d: 1, mode: "ended" },
        { a: "signOut", d: 0, mode: "remove" },
        kill(1, 10),
        signIn(1),
        restoreServer,
        signIn(1),
        sync(1),
      ],
      { devices: 3 },
    ),
    {
      accepts: ["restore"],
      check: ends("personalEvent", "personalEvent title 1"),
    },
  ),
  define(
    "restored value: the copy signs in again, and its name is in the account",
    script(
      [CALENDAR],
      1,
      [
        ...typedAndCopied,
        restoreServer,
        signIn(0, 1),
        type(2, "on the copy", calendarName),
        signIn(2),
      ],
      { accounts: 2 },
    ),
    { check: holds("calendar", { name: "on the copy" }) },
  ),
  define(
    // Seed 99802690: D02, loss 3. The later title is the one of the backup, so no
    // device sends it again. The change of device 0 waits until it signs in.
    "restored value: the title of the backup came back, and a change waits on a device that is signed out",
    devices([
      ...start,
      type(0, "waits"),
      signOut(0),
      type(1, "between"),
      sync(1),
      type(1, "A"),
      sync(1),
      restoreServer,
      signIn(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: ends("personalEvent", "waits") },
  ),
  define(
    // Seed 1020145: D02, loss 1. The "no" of device 0 has a wrong time and is in
    // the backup. Device 1 typed "no" as well, and never sent it.
    "restored value: the clock was put back before the exam mark was sent, and the other device had typed the same",
    script([MARK], 1, [
      type(0, "no", exam),
      type(1, "no", exam),
      type(1, "yes", exam),
      clock(0, -1000),
      sync(0),
      backUpServer,
      restoreServer,
    ]),
    { accepts: ["clock"], check: holds("classMark", { exam: "no" }) },
  ),
]
