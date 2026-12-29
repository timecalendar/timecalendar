import { describeScript, type Script } from "./script"

// The alarms that are sorted, and that no rule of the judge covers (D02, "A new loss is
// sorted", point 6). A random script that ends in one of these scripts is reported as
// known. The script counts and not the seed: a change of `drawScript` changes what a seed
// draws.
//
// To add one: play its seed, and take the script that `pnpm simulate --seed` prints. The
// sentence that covers it must hold for a story with no other rare thing than those that
// it names. `knownAlarms.test.ts` fails when an alarm of this list is gone: take it out.
//
// At a plain sync the judge says nothing when the colour or the exam mark of a line goes
// back to the one of a backup (edge case 132). Only the check of a joining looks at them.

export type KnownAlarm = {
  /** What draws it today, or null for a story by hand. */
  readonly seed: string | null
  /** The rule of the judge that it breaks, or null when the judge says nothing. */
  readonly rule: string | null
  readonly verdict: "accepted" | "false alarm"
  readonly story: string
  /** The sentence that covers it, or why nothing is lost. */
  readonly because: string
  readonly script: Script
}

export const KNOWN_ALARMS: readonly KnownAlarm[] = [
  {
    seed: "--seed 515528494",
    rule: "JOIN",
    verdict: "false alarm",
    story:
      "A phone without an account adds the calendar of a class in one colour, and the server loses it with a restore. The student adds it again as a new one, in another colour, then renews the first one. The sheet says that one calendar will be added, and that is right: the two become one in the account.",
    because:
      "The sheet is right (D05). The judge counts both copies, because each has a colour that the account lacks.",
    script: {
      devices: 3,
      signedIn: false,
      oldApp: false,
      accounts: 1,
      kinds: [0],
      shared: 1,
      page: 1000,
      actions: [
        {
          a: "signIn",
          d: 2,
          account: 0,
          choice: "add",
          under: { a: "add", d: 2, kind: 3, n: 2 },
        },
        { a: "restoreServer" },
        { a: "signIn", d: 0, account: 0, choice: "add" },
        { a: "sync", d: 0, fates: [] },
        { a: "add", d: 2, kind: 3, n: 4 },
        { a: "addAgain", d: 2, n: 5 },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 515746838",
    rule: "SIGN OUT",
    verdict: "accepted",
    story:
      "A calendar gets a name on B, then a later one on A, both offline. The clock of A goes 45 hours forward before A syncs, so the earlier name stays. A signs out and is not told that its name is lost.",
    because:
      'D02, 2: "the earlier one can stay instead, when a clock is changed between typing and sending". After a restore, the sign-out looks at the name without looking at the clock.',
    script: {
      devices: 3,
      signedIn: false,
      oldApp: false,
      accounts: 1,
      kinds: [0],
      shared: 1,
      page: 1000,
      actions: [
        { a: "signIn", d: 0, account: 0, choice: "add" },
        { a: "sync", d: 0, fates: [] },
        { a: "signIn", d: 1, account: 0, choice: "add" },
        { a: "restoreServer" },
        { a: "signIn", d: 1, account: 0, choice: "add" },
        { a: "signIn", d: 0, account: 0, choice: "add" },
        { a: "edit", d: 1, kind: 3, n: 3, field: 3 },
        { a: "edit", d: 0, kind: 3, n: 2, field: 6 },
        { a: "clock", d: 3, minutes: 2696 },
        { a: "sync", d: 3, tab: 1, fates: [] },
        { a: "step", d: 1, fate: "ok" },
        { a: "signOut", d: 3, mode: "remove" },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 515583465",
    rule: "TEXT",
    verdict: "accepted",
    story:
      "B types a description and syncs. A types a later one offline, and its clock goes 9 hours forward before it syncs: the one of B stays. The event is deleted elsewhere, and the line offers the one of B.",
    because:
      'D02, 2: "the earlier one can stay instead, when a clock is changed between typing and sending". The restore hides the clock from the judge.',
    script: {
      devices: 3,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1],
      shared: 3,
      page: 1000,
      actions: [
        { a: "delete", d: 3, kind: 1, n: 4 },
        { a: "together", d: 0, e: 0 },
        {
          a: "tabs",
          d: 2,
          fates: [],
          busy: { before: 1, kind: 1, n: 3, field: 0 },
        },
        { a: "edit", d: 1, kind: 0, n: 3, field: 3 },
        { a: "kill", d: 1, after: 5 },
        { a: "delete", d: 2, kind: 5, n: 4 },
        {
          a: "sync",
          d: 1,
          tab: 1,
          fates: [],
          busy: { before: 0, kind: 0, n: 4, field: 2 },
        },
        { a: "edit", d: 0, kind: 5, n: 0, field: 9 },
        { a: "restoreServer" },
        { a: "clock", d: 3, minutes: 560 },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 520595475 --series",
    rule: "REPLACED",
    verdict: "accepted",
    story:
      "B adds an event, and A moves it to another hour. The server is restored to before the event. B syncs first and gives the event back with its first hour, which stays.",
    because:
      'D02, 3: "Between two values given back, the first one to sync decides, even when its value is not the last one typed". The copied phone and the sign-out hide it from the judge.',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1],
      shared: 0,
      page: 1000,
      actions: [
        { a: "add", d: 1, kind: 3, n: 1 },
        { a: "sync", d: 1, fates: [] },
        { a: "clone", d: 3 },
        { a: "tabs", d: 3, fates: [] },
        {
          a: "slow",
          d: 2,
          kind: 3,
          n: 0,
          field: 8,
          e: 3,
          minutes: 5,
          fate: "ok",
        },
        {
          a: "slow",
          d: 0,
          kind: 1,
          n: 1,
          field: 6,
          e: 1,
          minutes: 1,
          fate: "loseAnswer",
        },
        { a: "step", d: 2, tab: 1, fate: "ok" },
        { a: "restoreServer" },
        { a: "signOut", d: 3, mode: "remove" },
      ],
    },
  },
  {
    seed: "--seed 515473139",
    rule: "TEXT",
    verdict: "accepted",
    story:
      "A types the text of a task, and its clock is 16 hours late when it sends it. B typed a later one, and the one of A stays. The task is deleted elsewhere, and the line offers the text of A.",
    because:
      'D02, 2: "the earlier one can stay instead, when a clock is changed between typing and sending". The clock alone is enough. With the lost answer and the 180 days of this script it is also 2 (a).',
    script: {
      devices: 3,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1, 2],
      shared: 2,
      page: 1000,
      actions: [
        { a: "edit", d: 0, kind: 1, n: 4, field: 6 },
        {
          a: "slow",
          d: 3,
          kind: 0,
          n: 4,
          field: 7,
          e: 0,
          minutes: 5,
          fate: "loseAnswer",
        },
        { a: "forget" },
        { a: "clock", d: 3, minutes: -990 },
        { a: "edit", d: 2, kind: 3, n: 5, field: 6 },
        { a: "sync", d: 2, fates: [] },
        { a: "delete", d: 1, kind: 2, n: 3 },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 515662242",
    rule: "JOIN",
    verdict: "accepted",
    story:
      "B and C delete an event before they have read its last colour. The server is restored to a backup from before that colour, and one of the deletions arrives first. The line goes back to the colour of the backup.",
    because:
      "Edge case 132. No text is lost. Only the check of a joining compares the colour of a line. At a plain sync the judge says nothing when a colour or an exam mark goes back: see the last story of this list.",
    script: {
      devices: 2,
      signedIn: false,
      oldApp: false,
      accounts: 1,
      kinds: [1],
      shared: 1,
      page: 1000,
      actions: [
        { a: "signIn", d: 0, account: 0, choice: "add" },
        { a: "sync", d: 0, fates: [] },
        { a: "signIn", d: 1, account: 0, choice: "add" },
        { a: "restoreServer" },
        { a: "sync", d: 1, fates: [] },
        { a: "sync", d: 3, tab: 1, fates: [] },
        { a: "signIn", d: 1, account: 0, choice: "add" },
        { a: "sync", d: 0, fates: [] },
        {
          a: "signIn",
          d: 0,
          account: 0,
          choice: "add",
          under: { a: "delete", d: 3, kind: 1, n: 4 },
        },
        {
          a: "tabs",
          d: 2,
          fates: [],
          busy: { before: 3, kind: 1, n: 2, field: 8 },
        },
        { a: "backUpServer" },
        { a: "clone", d: 3 },
        {
          a: "sync",
          d: 0,
          fates: ["loseRequest", "ok"],
          busy: { before: 3, kind: 2, n: 1, field: 7 },
        },
        { a: "signOut", d: 1, mode: "keep", online: true },
        { a: "restoreServer" },
        { a: "sync", d: 2, fates: [] },
        { a: "signIn", d: 1, account: 0, choice: "add" },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 514581271",
    rule: "REPLACED",
    verdict: "accepted",
    story:
      'A class is hidden offline on a phone whose clock is 23 hours late, the phone makes its backup, then syncs. The server is restored, and the student shows the class again. A phone made from that backup sends "hidden" once more, and it stays.',
    because:
      'D02, 2: "when a copy of the phone sends the change with another clock". No text is lost. The restore made the server forget that it knew this change.',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [0, 1, 2, 3],
      shared: 1,
      page: 1000,
      actions: [
        { a: "add", d: 2, kind: 3, n: 3 },
        { a: "clock", d: 2, minutes: -1381 },
        { a: "backUp", d: 2 },
        {
          a: "slow",
          d: 2,
          kind: 2,
          n: 2,
          field: 2,
          e: 1,
          minutes: 0,
          fate: "ok",
        },
        { a: "sync", d: 1, fates: [] },
        { a: "restoreServer" },
        { a: "edit", d: 1, kind: 3, n: 4, field: 0 },
        { a: "fromBackup", d: 2 },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 515543116",
    rule: "LAST",
    verdict: "accepted",
    story:
      "B types a note offline. A types a later one and syncs. The server is restored to before. The note of B still waits, and it stays.",
    because:
      'D02, 3: "a change that still waits on a device wins over a value that another device gives back, even one typed later". The copied phone and the emptied tables hide it from the judge.',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [2, 5],
      shared: 3,
      page: 1000,
      actions: [
        { a: "edit", d: 3, kind: 3, n: 2, field: 11 },
        { a: "edit", d: 2, kind: 5, n: 0, field: 3 },
        { a: "clone", d: 0 },
        { a: "tabs", d: 2, fates: [] },
        { a: "restoreServer", back: 3 },
        { a: "wipe", d: 0 },
      ],
      isCut: true,
    },
  },
  {
    seed: "--seed 515551932",
    rule: "LAST",
    verdict: "accepted",
    story:
      "A types a title and syncs, and the server makes a backup. It is restored to an older one, and B types a later title. It is restored again, to the newer backup: the title of A stays.",
    because:
      'D02, 3: "For the rest, the value of the newer backup stays, even when this device had a later one". Two more restores hide it from the judge.',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1],
      shared: 3,
      page: 1000,
      actions: [
        { a: "edit", d: 1, kind: 3, n: 0, field: 0 },
        { a: "step", d: 1, fate: "ok" },
        { a: "backUpServer" },
        { a: "restoreServer", back: 3 },
        {
          a: "sync",
          d: 0,
          fates: [],
          busy: { before: 1, kind: 5, n: 3, field: 0 },
        },
        { a: "restoreServer" },
        {
          a: "sync",
          d: 0,
          fates: [],
          busy: { before: 0, kind: 5, n: 4, field: 10 },
        },
        { a: "restoreServer", back: 3 },
        { a: "restoreServer", back: 1 },
      ],
      isCut: true,
    },
  },
  {
    seed: "--seed 1920023941 --moves",
    rule: "TEXT",
    verdict: "false alarm",
    story:
      "A phone is copied, and another text is typed over the same one on each of the two. The event is deleted elsewhere, the answers are lost, then the server is restored. Both later texts are in an open line at the end.",
    because:
      "Nothing is lost: the judge looks for the text that both students typed over.",
    script: {
      devices: 3,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1, 2],
      shared: 3,
      page: 1000,
      actions: [
        { a: "clone", d: 0 },
        { a: "edit", d: 0, kind: 3, n: 3, field: 0 },
        { a: "edit", d: 3, kind: 3, n: 1, field: 10 },
        { a: "delete", d: 2, kind: 4, n: 5 },
        { a: "changeOwner", d: 0, n: 3, to: 3 },
        { a: "sync", d: 0, fates: ["loseAnswer", "loseAnswer", "loseRequest"] },
        { a: "restoreServer" },
        { a: "together", d: 2, e: 2 },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 893407806 --moves",
    rule: "REPLACED",
    verdict: "false alarm",
    story:
      "A task is added after the backup of the server. A phone types in it and moves it to an event that another device deletes. The server is restored, and a third device gives the task back with its first text.",
    because:
      "Nothing is lost: the later text is in the line of the deleted event, on the phone that typed it.",
    script: {
      devices: 3,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1, 2],
      shared: 3,
      page: 1000,
      actions: [
        { a: "add", d: 2, kind: 5, n: 3 },
        { a: "tabs", d: 2, fates: [] },
        { a: "sync", d: 1, fates: [] },
        { a: "restoreServer" },
        { a: "edit", d: 1, kind: 1, n: 5, field: 4 },
        { a: "add", d: 1, kind: 1, n: 1 },
        { a: "delete", d: 3, kind: 4, n: 1 },
        { a: "changeOwner", d: 1, n: 4, to: 1 },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 880611405 --moves",
    rule: "DELETED",
    verdict: "accepted",
    story:
      "A restore erases the account. A phone deletes its events while it waits, and starts the account again. A copy of that phone still has one of the tasks, and brings it back.",
    because:
      'D02, "An item can also come back": deleted after the backup that the server was restored from. Nothing is lost.',
    script: {
      devices: 2,
      signedIn: false,
      oldApp: false,
      accounts: 1,
      kinds: [1, 2],
      shared: 3,
      page: 1000,
      actions: [
        { a: "signIn", d: 0, account: 0, choice: "add" },
        { a: "sync", d: 0, fates: [] },
        { a: "signIn", d: 1, account: 0, choice: "add" },
        { a: "clone", d: 3 },
        { a: "restoreServer" },
        { a: "delete", d: 3, kind: 4, n: 4 },
        { a: "changeOwner", d: 1, n: 3, to: 5 },
        { a: "signIn", d: 1, account: 0, choice: "add" },
        {
          a: "slow",
          d: 0,
          kind: 0,
          n: 1,
          field: 3,
          e: 1,
          minutes: 1,
          fate: "ok",
          does: "delete",
        },
        { a: "step", d: 1, fate: "ok" },
      ],
      isCut: false,
    },
  },
  {
    seed: "--seed 1620002832 --series",
    rule: "VALUE",
    verdict: "accepted",
    story:
      "A date of a series is an event of its own. A copy of the phone makes it repeat, after a restore that erased the account. Both start the account again, and the first one to sync has that date as a single one.",
    because:
      'D02, 5: "If another device writes the same field in the account without having read the value that was brought, the value of the other device is kept". The judge knows it for a value, and not for one that is empty.',
    script: {
      devices: 2,
      signedIn: false,
      oldApp: false,
      accounts: 1,
      kinds: [6, 7, 8],
      shared: 2,
      page: 1000,
      actions: [
        { a: "signIn", d: 0, account: 0, choice: "add" },
        { a: "clone", d: 0 },
        { a: "restoreServer" },
        { a: "add", d: 2, kind: 0, n: 5 },
      ],
    },
  },
  {
    seed: "--seed 2026303083 --edits",
    rule: "CALENDAR",
    verdict: "accepted",
    story:
      "A makes an event repeat, and deletes all its dates but one. B, which has not seen it, types a place. A then makes the date that is left an event of its own, by its exam mark. The place is on a series that shows nowhere.",
    because:
      'Design of the repeating events, "Two devices that change one series before they sync": "What was typed shows nowhere and is not offered back". The judge knows it until that date is moved.',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [2],
      shared: 1,
      page: 1000,
      actions: [
        {
          a: "addEvent",
          d: 0,
          title: "Title 1",
          day: "2026-10-08",
          hour: ["09:15", 120],
        },
        { a: "sync", d: 0, fates: [] },
        { a: "sync", d: 1, fates: [] },
        {
          a: "editDate",
          d: 1,
          on: 5,
          edit: { do: "change", repeat: { unit: "week" } },
          answer: 0,
        },
        { a: "editDate", d: 1, on: 1, edit: { do: "delete" }, answer: 1 },
        {
          a: "editDate",
          d: 0,
          on: 7,
          edit: { do: "change", place: "Place 7" },
          answer: 0,
        },
        {
          a: "editDate",
          d: 1,
          on: 0,
          edit: { do: "exam", exam: "no" },
          answer: 1,
        },
        { a: "sync", d: 0, fates: [] },
        { a: "sync", d: 1, fates: [] },
        {
          a: "editDate",
          d: 1,
          on: 2,
          edit: {
            do: "change",
            days: -2,
            title: "Title 8",
            hour: ["19:30", 60],
          },
          answer: 2,
        },
      ],
    },
  },
  {
    seed: "--seed 1930002344 --edits",
    rule: "CALENDAR",
    verdict: "false alarm",
    story:
      'Two devices choose "Jamais" on the same date of a series, and neither has seen the other. One then makes that date repeat on other days of the week. The other gives the series a later end, so it covers that day again. The day is empty at the end, and the event shows on the days that were chosen last.',
    because:
      'Design of the repeating events, "Two devices that change one series before they sync": "each title, place, note and task is still on a date or offered back, but a date is wrong or shows twice". The judge accepts it when the series does not cover that day.',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [2],
      shared: 1,
      page: 1000,
      actions: [
        {
          a: "addEvent",
          d: 0,
          title: "Title 1",
          day: "2026-10-08",
          hour: ["19:30", 60],
          repeat: { until: "2026-11-19", every: 2 },
        },
        { a: "sync", d: 0, fates: [] },
        { a: "step", d: 1, fate: "ok" },
        {
          a: "editDate",
          d: 0,
          on: 1,
          edit: { do: "change", repeat: null },
          answer: 1,
        },
        {
          a: "editDate",
          d: 1,
          on: 1,
          edit: { do: "change", repeat: null },
          answer: 2,
        },
        {
          a: "editDate",
          d: 1,
          on: 1,
          edit: { do: "change", repeat: { unit: "week", weekdays: [3, 4] } },
          answer: 1,
        },
        {
          a: "editDate",
          d: 1,
          on: 4,
          edit: { do: "change", repeat: { unit: "week", weekdays: [5, 6, 7] } },
          answer: 1,
        },
        {
          a: "editDate",
          d: 0,
          on: 2,
          edit: { do: "change", repeat: { until: "2026-12-01" } },
          answer: 0,
        },
      ],
    },
  },
  {
    seed: "--seed 1810586743",
    rule: null,
    verdict: "accepted",
    story:
      "B has read the account after a restore, and its next request, which gives back the title of the backup, is lost. A types a later title and syncs. The server is restored again, and B syncs first: the title of the backup stays.",
    because:
      'D02, 3: what a device had prepared to give back is still sent after a second restore, and the first one to sync decides. The judge says "restore".',
    script: {
      devices: 2,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1],
      shared: 1,
      page: 1000,
      actions: [
        { a: "edit", d: 0, kind: 0, n: 0, field: 0, value: "of the backup" },
        { a: "sync", d: 0, fates: [] },
        { a: "sync", d: 1, fates: [] },
        { a: "backUpServer" },
        { a: "edit", d: 1, kind: 0, n: 0, field: 1 },
        { a: "sync", d: 1, fates: [] },
        { a: "restoreServer" },
        { a: "edit", d: 0, kind: 0, n: 0, field: 0, value: "typed between" },
        { a: "sync", d: 0, fates: [] },
        { a: "kill", d: 1, after: 13 },
        { a: "sync", d: 1, fates: [] },
        { a: "restoreServer" },
        { a: "sync", d: 1, fates: [] },
        { a: "sync", d: 0, fates: [] },
      ],
    },
  },
  {
    seed: null,
    rule: null,
    verdict: "accepted",
    story:
      "The story of 515662242 without a joining, with an exam mark too: the line goes back to the colour and to the exam mark of the backup, and the judge says nothing.",
    because: "Edge case 132. No text is lost.",
    script: {
      devices: 3,
      signedIn: true,
      oldApp: false,
      accounts: 1,
      kinds: [1],
      shared: 1,
      page: 1000,
      isCut: false,
      actions: [
        { a: "edit", d: 0, kind: 0, n: 0, field: 0, value: "Title" },
        { a: "sync", d: 0, fates: [] },
        { a: "delete", d: 1, kind: 0, n: 0 },
        { a: "delete", d: 2, kind: 0, n: 0 },
        { a: "backUpServer" },
        { a: "edit", d: 0, kind: 0, n: 0, field: 1, value: "#00aa00" },
        { a: "edit", d: 0, kind: 0, n: 0, field: 4, value: "yes" },
        { a: "sync", d: 0, fates: [] },
        { a: "sync", d: 1, fates: [] },
        { a: "restoreServer" },
        { a: "sync", d: 2, fates: [] },
        { a: "sync", d: 1, fates: [] },
        { a: "sync", d: 0, fates: [] },
      ],
    },
  },
]

/** The alarm of this list with the same script, if any. */
export function findKnown(script: Script): KnownAlarm | null {
  const text = describeScript(script)
  return (
    KNOWN_ALARMS.find(
      (one) => one.rule !== null && describeScript(one.script) === text,
    ) ?? null
  )
}
