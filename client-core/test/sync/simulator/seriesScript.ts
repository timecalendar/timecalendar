import {
  type Action,
  type ActionName,
  createRandom,
  drawOne,
  type Random,
  type Script,
} from "./script"
import { CHANGED_DATE, DATE_MARK, SERIES } from "./series"

const [EVENT, TASK] = [1, 2]

/** Those of `drawScript`, but for the ones that change the version of an app. */
const DRAWN: readonly ActionName[] = [
  "add",
  "edit",
  "clear",
  "tooLong",
  "delete",
  "undo",
  "openForm",
  "saveForm",
  "restoreOffer",
  "closeOffer",
  "sync",
  "step",
  "tabs",
  "together",
  "slow",
  "replay",
  "signIn",
  "signOut",
  "putBack",
  "kill",
  "clone",
  "backUp",
  "fromBackup",
  "wipe",
  "clock",
  "wait",
  "backUpServer",
  "restoreServer",
  "forget",
]
const MUTABLE: ReadonlySet<ActionName> = new Set([
  "clear",
  "tooLong",
  "delete",
  "replay",
  "signOut",
  "kill",
  "clone",
  "wipe",
  "clock",
  "restoreServer",
])

/** Where the title is, among the fields of a series in each version, and of a date. */
const TITLE = 9

/**
 * A date gets the title that its series has too, and the series another one, which the
 * date follows. Every other text is typed once, so chance never makes two of them equal.
 */
function drawFollowed(random: Random): readonly Action[] {
  const d = random.upTo(3)
  const type = (choice: number, value: string): Action => {
    const kind = [SERIES, CHANGED_DATE].indexOf(choice)
    return { a: "edit", d, kind, n: random.upTo(5), field: TITLE, value }
  }
  return [
    type(CHANGED_DATE, "Match"),
    type(SERIES, "Match"),
    type(SERIES, random.pick(["Wide", "Large"])),
  ]
}

/** The judge asks for the text that was typed, and a date that followed has another one. */
const isDeletion = (action: Action) =>
  action.a === "delete" ||
  (action.a === "slow" && action.does === "delete") ||
  (action.a === "signIn" && action.under?.a === "delete")

/**
 * Repeating events on several devices. Device 1 has the version from before them, or
 * the first one that stores them, and goes from one to the other: an update over the
 * air can be taken back. A newer one cannot, so the others keep theirs.
 */
export function drawSeries(seed: number): Script {
  const random = createRandom(seed)
  const names = DRAWN.filter(
    (name) => !MUTABLE.has(name) || random.isTrue(0.65),
  )
  const others = [EVENT, TASK].filter(() => random.isTrue(0.3))
  const change = (): Action =>
    random.isTrue()
      ? { a: "upgrade", d: 1, first: true }
      : { a: "downgrade", d: 1 }
  const isFollowed = random.isTrue(0.3)
  const draw = (): readonly Action[] => {
    if (random.isTrue(0.08)) return [change()]
    if (isFollowed && random.isTrue(0.15)) return drawFollowed(random)
    const drawn = drawOne(random, names)
    return isFollowed && isDeletion(drawn) ? [] : [drawn]
  }
  return {
    devices: 2 + random.upTo(1),
    signedIn: random.isTrue(0.8),
    oldApp: true,
    accounts: 1 + random.upTo(1),
    kinds: [SERIES, CHANGED_DATE, DATE_MARK, ...others],
    shared: random.upTo(4),
    page: random.pick([2, 4, 1000]),
    actions: Array.from({ length: 5 + random.upTo(35) }, draw).flat(),
  }
}
