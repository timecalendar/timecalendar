import {
  add,
  type Case,
  define,
  demand,
  EVENT,
  note,
  script,
  signIn,
  SUBJECT,
  sync,
  type,
} from "./cases"
import type { Action, Script, SignIn } from "./script"
import type { End } from "./world"

// D04: an older copy is already set aside, and a second one is never made. The
// values of the phone that differ are then on the sheet, before the answer.

const leave: Action = { a: "signOut", d: 1, mode: "keep" }
const putBack: readonly Action[] = [leave, { a: "putBack", d: 1 }]

type More = {
  readonly answer?: Partial<SignIn>
  readonly before?: readonly Action[]
  readonly after?: readonly Action[]
}
/** Phone 1 has a copy of "older". Its note is "LEA" and the account's is "TOM". */
export const noteDiffers = ({
  answer = {},
  before = [],
  after = [],
}: More = {}): Script =>
  script(
    [SUBJECT, EVENT],
    0,
    [
      add(0),
      type(0, "of the first account", note),
      signIn(0),
      sync(0),
      add(2),
      type(2, "TOM", note),
      signIn(2, 1),
      sync(2),
      add(1),
      type(1, "older", note),
      signIn(1),
      leave,
      type(1, "LEA", note),
      ...before,
      { a: "signIn", d: 1, account: 1, choice: "add", ...answer },
      ...after,
    ],
    { accounts: 2, devices: 3, signedIn: false },
  )

export const notesOf = ({ devices }: End, d: number) =>
  devices[d]?.records
    .filter(({ kind }) => kind === "subject")
    .map(({ fields }) => fields.note)
const hasNote = (text: string) => (end: End) => {
  const found = notesOf(end, 1)
  demand(JSON.stringify(found) === JSON.stringify([text]), text, found)
}

/** "LEA" and "older" were never sent to an account. */
const accepts = ["joined"] as const
export const NOT_KEPT_CASES: readonly Case[] = [
  define(
    "joining: only a note differs and no copy can hold it, so there is a sheet, and [Add]",
    noteDiffers(),
    { accepts, check: hasNote("TOM") },
  ),
  define(
    "joining: a note that no copy could hold was erased, and the older copy is put back",
    noteDiffers({ after: putBack }),
    { accepts, check: hasNote("older") },
  ),
  define(
    "joining: a note that no copy could hold, refused: it takes the place of the older copy",
    noteDiffers({ answer: { choice: "doNotAdd" }, after: putBack }),
    { accepts, check: hasNote("LEA") },
  ),
  define(
    "joining: an event is missing too, and the note changes under the sheet",
    noteDiffers({
      before: [add(1, 1)],
      answer: { under: { a: "all", actions: [type(1, "LEA 2", note)] } },
    }),
    { accepts, check: hasNote("TOM") },
  ),
  define(
    "joining: a note that no copy could hold, and the sheet is closed",
    noteDiffers({ answer: { choice: "cancel" } }),
    { accepts: ["notSentYet"], check: hasNote("LEA") },
  ),
]
