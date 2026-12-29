import { EXCEPTIONS, type Exception, type Loss, Violation } from "./judge"
import { type Action, describeScript, type Script, shorten } from "./script"
import type { Outcome } from "./world"

// What an alarm really needs. A rare thing can hide the reason of a loss from the judge,
// so the shortest script that gives the alarm has it, and the loss does not need it. Here
// the rare things go for as long as the same value is lost, also when the judge is
// content without them. It then says why.

/** Null for an action that is ordinary. The list is the one of D02, "A new loss is sorted". */
function getRareName(action: Action): string | null {
  switch (action.a) {
    case "restoreServer":
      return "a restore of the server"
    case "clone":
    case "fromBackup":
      return "a copied phone"
    case "clock":
      return "a changed clock"
    case "loseCalendar":
      return "a calendar that the server lost"
    case "wipe":
      return "emptied tables"
    case "forget":
      return "180 days without an answer"
    case "wait":
      // The actions around a wait of exactly 30 days bring it past them.
      return action.hours >= 30 * 24 ? "more than 30 days" : null
    default:
      return null
  }
}

/** The actions that happen during this one: under a sheet, or while a form is open. */
const getInner = (action: Action): readonly Action[] => {
  if (action.a === "editDate")
    return [...(action.opened ?? []), ...(action.asked ?? [])]
  if (action.a === "slow") return action.meanwhile ?? []
  if (action.a !== "signIn" || !action.under) return []
  if (action.under.a === "session") return []
  return action.under.a === "all" ? action.under.actions : [action.under]
}
const getRareIn = (actions: readonly Action[]): readonly string[] =>
  actions.flatMap((action) => {
    const name = getRareName(action)
    return [...(name ? [name] : []), ...getRareIn(getInner(action))]
  })

/** An action keeps its number when others go. No text of a script shows a symbol. */
const NUMBER = Symbol("number")
const numberOf = (step: object | null): unknown =>
  step === null ? null : (step as { [NUMBER]?: number })[NUMBER]
const fieldOf = (what: string) => what.slice(what.lastIndexOf(".") + 1)
const isSameChange = (a: Loss["lost"], b: Loss["lost"]) =>
  numberOf(a.step) === numberOf(b.step) && fieldOf(a.what) === fieldOf(b.what)
/**
 * The change never left its device, or went away with it, for a reason that the student
 * knows. The alarm is about a change that somebody had to keep: that is another story.
 */
const LEFT_WITH_ITS_DEVICE: ReadonlySet<Exception | null> = new Set([
  "removed",
  "notSentYet",
  "joined",
  "lostDevice",
  "refused",
  "duplicate",
])
/** The value that the same action typed, and the same one in its place, if any was named. */
const isSameLoss = (alarm: Loss, { lost, kept, reason }: Loss) =>
  !LEFT_WITH_ITS_DEVICE.has(reason) &&
  isSameChange(alarm.lost, lost) &&
  (alarm.kept === null || (kept !== null && isSameChange(alarm.kept, kept)))

/** The words of an alarm, without the names, the numbers and the texts of its script. */
const wordsOf = (message: string) =>
  message
    .replace(/"(?:[^"\\]|\\.)*"/gu, " ")
    .split(/\s+/u)
    .filter((word) => /^[a-z]+[,:]?$/iu.test(word))
    .join(" ")

export type Story = {
  readonly script: Script
  /** The rare things that it still has, one name for each. */
  readonly rare: readonly string[]
  /** Null when the judge names no value: the story then gives the same alarm. */
  readonly loss: Loss | null
  /** What the judge says of that value in this story. */
  readonly reasons: readonly Exception[]
  /** What it says when it accepts nothing. */
  readonly alarm: string | null
}

const lossesIn = ({ losses, failure }: Outcome): readonly Loss[] => [
  ...losses,
  ...(failure instanceof Violation && failure.loss ? [failure.loss] : []),
]

/** Every choice of some of these, the smallest ones first. */
function* chooseFew<T>(all: readonly T[]): Generator<readonly T[]> {
  let last: (readonly T[])[] = [[]]
  for (let size = 0; size <= all.length; size += 1) {
    yield* last
    last = last.flatMap((some) =>
      all
        .slice(some.length ? all.indexOf(some.at(-1) as T) + 1 : 0)
        .map((one) => [...some, one]),
    )
  }
}
/** With more rare things than this, each one is only left out by itself. */
const MOST_RARE = 8

/** Null when the script gives no alarm of the judge. */
export async function findSmallestStory(
  script: Script,
  play: (script: Script) => Promise<Outcome>,
): Promise<Story | null> {
  const numbered = {
    ...script,
    actions: script.actions.map((one, n) => ({ ...one, [NUMBER]: n })),
  }
  const { failure } = await play(numbered)
  if (!(failure instanceof Violation)) return null
  const { loss } = failure
  const isStill = async (candidate: Script) => {
    const outcome = await play(candidate)
    if (loss) return lossesIn(outcome).some((one) => isSameLoss(loss, one))
    return (
      outcome.failure instanceof Violation &&
      wordsOf(outcome.failure.message) === wordsOf(failure.message)
    )
  }

  const rare = numbered.actions.filter((one) => getRareName(one) !== null)
  const findFewest = async (): Promise<Script> => {
    if (rare.length > MOST_RARE) return numbered
    for (const some of chooseFew(rare)) {
      const actions = numbered.actions.filter(
        (one) => !rare.includes(one) || some.includes(one),
      )
      const copies = rare.filter(
        (one) => getRareName(one) === "a copied phone" && !some.includes(one),
      ).length
      // Another phone of the same student may do what the copy did.
      for (const devices of new Set([
        script.devices,
        script.devices + copies,
      ])) {
        const candidate = { ...numbered, devices, actions }
        if (await isStill(candidate)) return candidate
      }
    }
    return numbered
  }
  const smallest = await shorten(await findFewest(), isStill)
  const end = await play(smallest)
  const found = loss
    ? lossesIn(end).filter((one) => isSameLoss(loss, one))
    : null
  return {
    script: smallest,
    rare: getRareIn(smallest.actions),
    loss: found?.[0] ?? null,
    reasons: [
      ...new Set(
        found?.flatMap(({ reason }) => (reason ? [reason] : [])) ?? [],
      ),
    ],
    alarm: end.failure instanceof Violation ? end.failure.message : null,
  }
}

function describeRare(rare: readonly string[]): string {
  if (rare.length === 0) return "none"
  const names = [...new Set(rare)].map((name) => {
    const count = rare.filter((one) => one === name).length
    return count > 1 ? `${name} (${count} times)` : name
  })
  return `${rare.length}: ${names.join(", ")}`
}

export function describeStory(story: Story): string {
  const { script, rare, loss, reasons, alarm } = story
  // An alarm of the calendar begins with the whole story, and ends with what is wrong.
  const wrong = alarm?.split("\n").at(-1) ?? "nothing"
  const says = reasons.map((name) => `accepted, ${name}. ${EXCEPTIONS[name]}`)
  return [
    loss
      ? "The smallest story found where the same value is gone, also when the judge accepts it:"
      : "This alarm names no value. The smallest story found with the same alarm:",
    describeScript(script),
    ...(loss
      ? [`The judge looks for: ${loss.lost.what}, ${loss.lost.value}`]
      : []),
    ...(loss?.kept ? [`It finds: ${loss.kept.value}`] : []),
    `Rare things in it: ${describeRare(rare)}`,
    `What the judge says there: ${says.length > 0 ? says.join("; ") : `the alarm, ${wrong}`}`,
  ].join("\n")
}
