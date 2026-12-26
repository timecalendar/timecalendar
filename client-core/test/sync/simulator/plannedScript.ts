import { addDays } from "./calendar"
import type { DateEdit } from "./plannedEdits"
import {
  type Action,
  createRandom,
  pressDuringRequests,
  type Random,
  type Script,
} from "./script"
import { TASK } from "./cases"

// Random scripts where the students change the dates of a series as the apps do.

const HOURS = [
  ["18:00", 90],
  ["19:30", 60],
  ["09:15", 120],
] as const
const START = "2026-10-08"

/** Each text is typed once, so the judge knows who typed the one that shows. */
function createTexts() {
  let count = 0
  return (name: string) => `${name} ${++count}`
}
type Texts = ReturnType<typeof createTexts>

const drawWeekdays = (random: Random) =>
  ([1, 2, 3, 4, 5, 6, 7] as const).filter(() => random.isTrue(0.3))

type Rule = NonNullable<Extract<DateEdit, { do: "change" }>["repeat"]>

function drawRule(random: Random): Rule {
  const until = addDays(START, 7 + random.upTo(50))
  const weekdays = drawWeekdays(random)
  return random.pick<Rule>([
    { until },
    { until },
    { every: 1 + random.upTo(1) },
    { unit: "day", every: 2 + random.upTo(4) },
    { unit: "week", ...(weekdays.length > 0 && { weekdays }) },
  ])
}

function drawEdit(random: Random, texts: Texts): DateEdit {
  const days = random.pick([-2, -1, 1, 1, 7])
  const hour = random.pick(HOURS)
  return random.pick<() => DateEdit>([
    () => ({ do: "delete" }),
    () => ({ do: "delete" }),
    () => ({ do: "change", title: texts("Title") }),
    () => ({ do: "change", title: texts("Title") }),
    () => ({ do: "change", place: texts("Place") }),
    () => ({ do: "change", notes: texts("Notes") }),
    () => ({ do: "change", hour }),
    () => ({ do: "change", days }),
    () => ({ do: "change", days, title: texts("Title"), hour }),
    () => ({ do: "change", repeat: null }),
    () => ({ do: "change", repeat: null, notes: texts("Notes") }),
    () => ({ do: "change", repeat: drawRule(random) }),
    () => ({ do: "change", repeat: drawRule(random), place: texts("Place") }),
    () => ({ do: "exam", exam: random.pick(["yes", "no"] as const) }),
    () => ({ do: "task", text: texts("Task") }),
    () => ({ do: "task", text: texts("Task") }),
  ])()
}

const isOnline = ({ a }: Action) => a === "sync" || a === "step"

/** What else happens in some of the scripts, each at a moment of its own. */
function drawTrouble(random: Random): (readonly Action[])[] {
  const none: readonly Action[] = []
  return [
    random.isTrue(0.15) ? [{ a: "backUpServer" }] : none,
    random.isTrue(0.15) ? [{ a: "restoreServer" }] : none,
    random.isTrue(0.1) ? [{ a: "fillAccounts", isFull: true }] : none,
    random.isTrue(0.05) ? [{ a: "fillAccounts", isFull: false }] : none,
  ]
}

export function drawPlanned(seed: number): Script {
  const random = createRandom(seed)
  const texts = createTexts()
  const devices = 2 + random.upTo(1)
  const draw = (): Action => {
    const d = random.upTo(devices - 1)
    const n = random.upTo(5)
    const isEdit = random.isTrue(0.5)
    if (isEdit) {
      // The first dates more often: several rules are about them.
      const on = random.isTrue() ? random.upTo(2) : random.upTo(9)
      const edit = drawEdit(random, texts)
      return { a: "editDate", d, on, edit, answer: random.upTo(2) }
    }
    return random.pick<() => Action>([
      () => ({ a: "sync", d, fates: [] }),
      () => ({ a: "sync", d, fates: [] }),
      () => ({ a: "sync", d, fates: [] }),
      () => ({
        a: "step",
        d,
        fate: random.pick(["ok", "loseAnswer", "loseRequest"]),
      }),
      () => ({ a: "step", d, fate: "ok" }),
      () => ({ a: "undoEdit", d }),
      () => ({ a: "changeOwner", d, n, to: random.upTo(5) }),
      () => ({ a: "delete", d, kind: 0, n }),
      () => ({ a: "restoreOffer", d, n }),
    ])()
  }
  const weekdays = drawWeekdays(random)
  const start: Action = {
    a: "addEvent",
    d: 0,
    title: texts("Title"),
    day: START,
    hour: random.pick(HOURS),
    ...(random.isTrue(0.85) && {
      repeat: {
        until: addDays(START, 21 + random.upTo(30)),
        ...(random.isTrue(0.2) && { every: 2 }),
        ...(weekdays.includes(4) && { weekdays }),
      },
    }),
  }
  // Without a network until the end, whatever it wants to send.
  const away = random.isTrue(0.2) ? random.upTo(devices - 1) : null
  const drawn = Array.from({ length: 4 + random.upTo(16) }, draw).filter(
    (action) => !("d" in action && action.d === away && isOnline(action)),
  )
  for (const trouble of drawTrouble(random))
    drawn.splice(random.upTo(drawn.length), 0, ...trouble)
  const both = Array.from({ length: devices }, (_, d): Action => ({
    a: "sync",
    d,
    fates: [],
  }))
  return {
    devices,
    signedIn: true,
    oldApp: false,
    accounts: 1,
    kinds: [TASK],
    shared: 0,
    page: random.pick([1, 2, 4, 1000]),
    actions: [start, ...both, ...pressDuringRequests(seed, drawn, away)],
  }
}
