import {
  all,
  backUpServer,
  type Case,
  demand,
  restoreServer,
  signIn,
  sync,
} from "./cases"
import type { Action } from "./script"
import {
  devices,
  exam,
  first,
  fourth,
  laptop,
  meets,
  never,
  phone,
  save,
  second,
  shows,
  task,
  third,
  undo,
} from "./seriesEditScripts"
import type { End } from "./world"

// A place, a note or an exam mark that nobody ever set is not one that a student emptied.
// The copy of a date must not say so: it would win over the note that another device typed,
// or gives back after a restore of the server.

const water = { notes: "Bring water" }
const judo = { title: "Judo" }

/** The first device to sync did not have the note, and the second one gives it back. */
const restored = [restoreServer, sync(phone), sync(laptop), sync(phone)]

const signOut: Action = { a: "signOut", d: phone, mode: "keep" }
const join = [signIn(phone), sync(phone), sync(laptop)]
const withStadium = shows(
  "10-08 18:00 Club",
  "10-15 18:00 Club",
  "10-22 19:00 Club, Stadium, Bring water",
  "10-29 18:00 Club",
  "11-05 18:00 Club",
)

const hasMark = ({ accounts: [account = []] }: End) => {
  const marked = account.filter(({ fields }) => fields.exam === "yes")
  demand(marked.length === 1, "the exam mark", marked)
}

export const NEVER_SET_CASES: readonly Case[] = [
  devices(
    "a note typed on a changed date is back after a restore",
    [
      backUpServer,
      save(phone, third, "this", judo),
      sync(phone),
      sync(laptop),
      save(laptop, third, "this", water),
      sync(laptop),
      ...restored,
    ],
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Club",
      "10-22 18:00 Judo, Bring water",
      "10-29 18:00 Club",
      "11-05 18:00 Club",
    ),
  ),
  devices(
    "an exam mark put on a changed date is back after a restore",
    [
      backUpServer,
      save(phone, third, "this", judo),
      sync(phone),
      sync(laptop),
      exam(laptop, third),
      sync(laptop),
      ...restored,
    ],
    hasMark,
  ),
  devices(
    "a note typed on the end of a series is back after a restore",
    [
      backUpServer,
      save(phone, fourth, "following", judo),
      sync(phone),
      sync(laptop),
      save(laptop, fourth, "all", water),
      sync(laptop),
      ...restored,
    ],
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Club",
      "10-22 18:00 Club",
      "10-29 18:00 Judo, Bring water",
      "11-05 18:00 Judo, Bring water",
    ),
  ),
  devices(
    "a date gets a new hour and the note of its series here, and a new place there",
    [
      save(laptop, first, "all", water),
      save(laptop, second, "this", { hour: ["19:00", 90] }),
      sync(laptop),
      save(phone, second, "this", { place: "Stadium" }),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club, Bring water",
        "10-15 19:00 Club, Stadium, Bring water",
        "10-22 18:00 Club, Bring water",
        "10-29 18:00 Club, Bring water",
        "11-05 18:00 Club, Bring water",
      ),
      meets(),
    ),
  ),
  // Seed 2026300688 of `--edits`: no other date shows the note.
  devices(
    "the one date that still shows a note is changed here, and there without the note",
    [
      save(laptop, first, "following", { ...never, ...water }),
      task(phone, first, "Racket"),
      save(phone, third, "following", { ...never, notes: "Later" }),
      sync(phone),
      sync(laptop),
      save(laptop, second, "this", { hour: ["19:00", 90] }),
      save(phone, second, "this", { place: "Stadium" }),
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    shows(
      "10-08 18:00 Club, [Racket]",
      "10-15 19:00 Club, Stadium, Bring water",
      "10-22 18:00 Club, Later",
    ),
  ),
  devices(
    "all get a note, with a changed date whose own note was emptied",
    [
      save(laptop, third, "this", { ...judo, ...water }),
      save(laptop, third, "this", { notes: null }),
      save(laptop, first, "all", water),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club, Bring water",
        "10-15 18:00 Club, Bring water",
        "10-22 18:00 Judo, Bring water",
        "10-29 18:00 Club, Bring water",
        "11-05 18:00 Club, Bring water",
      ),
      meets(),
    ),
  ),
  devices(
    "a note of the series is emptied here with the hour of a date, and that date has it there",
    [
      save(laptop, first, "all", water),
      sync(laptop),
      sync(phone),
      save(phone, third, "this", { place: "Stadium" }),
      save(laptop, first, "all", { notes: null }),
      save(laptop, third, "this", { hour: ["19:00", 90] }),
      sync(laptop),
      sync(phone),
    ],
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Club",
      "10-22 19:00 Club, Stadium",
      "10-29 18:00 Club",
      "11-05 18:00 Club",
    ),
  ),
  devices(
    "a first note is taken back after the other device received it",
    [
      save(laptop, third, "this", judo),
      save(laptop, third, "this", water),
      sync(laptop),
      sync(phone),
      undo(laptop),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Judo",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
  ),
  devices(
    "a phone brings its note into the account, where that date has none",
    [
      signOut,
      save(phone, third, "this", { place: "Stadium", ...water }),
      save(laptop, third, "this", { hour: ["19:00", 90] }),
      sync(laptop),
      ...join,
    ],
    withStadium,
  ),
  devices(
    "a phone without the note of a date joins the account that has it",
    [
      signOut,
      save(phone, third, "this", { place: "Stadium" }),
      save(laptop, third, "this", { hour: ["19:00", 90], ...water }),
      sync(laptop),
      ...join,
    ],
    withStadium,
  ),
  devices(
    "a first note is taken back, and a phone that signed out with it joins again",
    [
      save(laptop, third, "this", judo),
      save(laptop, third, "this", water),
      sync(laptop),
      sync(phone),
      signOut,
      undo(laptop),
      sync(laptop),
      ...join,
    ],
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Club",
      "10-22 18:00 Judo",
      "10-29 18:00 Club",
      "11-05 18:00 Club",
    ),
  ),
  devices(
    "a first exam mark is taken back after the other device received it",
    [
      save(laptop, third, "this", judo),
      exam(laptop, third),
      sync(laptop),
      sync(phone),
      undo(laptop),
      sync(laptop),
      sync(phone),
    ],
    ({ accounts: [account = []] }) => {
      const marked = account.filter(({ fields }) => fields.exam === "yes")
      demand(marked.length === 0, "no exam mark", marked)
    },
  ),
]

/** The bugs that each of these scripts finds alone. */
export const NEVER_SET_SPOTS = (
  [
    [
      "copySaysEmptied",
      "a note typed on a changed date is back after a restore",
    ],
    [
      "copySaysEmptied",
      "an exam mark put on a changed date is back after a restore",
    ],
    [
      "copySaysEmptied",
      "a note typed on the end of a series is back after a restore",
    ],
    [
      "copySaysEmptied",
      "the one date that still shows a note is changed here, and there without the note",
    ],
    [
      "firstTextStays",
      "a first note is taken back, and a phone that signed out with it joins again",
    ],
    [
      "copyForgetsEmptied",
      "a note of the series is emptied here with the hour of a date, and that date has it there",
    ],
    [
      "emptiedKept",
      "all get a note, with a changed date whose own note was emptied",
    ],
    [
      "firstTextStays",
      "a first note is taken back after the other device received it",
    ],
    [
      "firstTextStays",
      "a first exam mark is taken back after the other device received it",
    ],
  ] as const
).map(([bug, name]) => ({
  bug,
  one: NEVER_SET_CASES.find((one) => one.name === `dates: ${name}`)!,
}))
