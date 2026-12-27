import { expect, it } from "vitest"
import {
  changesToSave,
  type EventFormValues,
  type HeldFields,
  knownOf,
  textsOnForm,
  textsTypedOver,
  type TypedTexts,
  withFieldsHeld,
  withFieldsLeft,
  withTextTyped,
} from "../src/events"
import { createRandom, type Random } from "./sync/simulator/script"

// Random forms, from fixed seeds: texts with spaces, typed, left, changed on another
// device, typed back. The save writes what the student typed, all of it and nothing else.

const FIELDS = ["title", "location"] as const
type Field = (typeof FIELDS)[number]

const OPENED: EventFormValues = {
  title: "Basket",
  startsAt: new Date("2026-10-23T16:00Z"),
  endsAt: new Date("2026-10-23T17:30Z"),
  color: "#E91E63",
  location: "",
  description: "",
}

const saved = (text: string) => text.trim()
const isSame = (text: string, other: string) => saved(text) === saved(other)

/**
 * What the student did in a field since it last followed the event: the text that was there,
 * and whether they changed it. Spaces around a text change nothing.
 */
type Draft = { first: string; isChanged: boolean }

function draftAfter(
  draft: Draft | undefined,
  text: string,
  { shown, known }: Record<"shown" | "known", string>,
): Draft | undefined {
  if (text === known) return undefined
  const { first, isChanged } = draft ?? { first: known, isChanged: false }
  if (isSame(text, shown)) return { first, isChanged }
  if (!isSame(text, first)) return { first, isChanged: true }
  return { first: known, isChanged: !isSame(text, known) }
}

function textTyped(random: Random, shown: string, known: string): string {
  const word = random.pick(["", "Basket", "Match", "Final", known, shown])
  const text = random.isTrue(0.4) ? shown : word
  return random.pick([text, text, `${text} `, ` ${text}`, saved(text)])
}

function playForm(random: Random) {
  let now = OPENED
  let typed: TypedTexts = {}
  let held: HeldFields = {}
  const drafts: Partial<Record<Field, Draft | undefined>> = {}
  const story: string[] = []
  const count = 2 + random.upTo(9)
  for (let step = 0; step < count; step += 1) {
    const field = random.pick(FIELDS)
    const act = random.pick(["type", "type", "change", "enter", "leave"])
    const known = knownOf(now, held)
    if (act === "enter") held = withFieldsHeld(held, [field], now)
    else if (act === "leave") held = withFieldsLeft(held, [field])
    else if (act === "change")
      now = { ...now, [field]: random.pick(["", "Basket", "Match", "Final"]) }
    else {
      const shown = textsOnForm(typed, known)[field]
      const text = textTyped(random, shown, known[field])
      const at = { shown, known: known[field] }
      drafts[field] = draftAfter(drafts[field], text, at)
      typed = withTextTyped(typed, field, text, known)
    }
    const text = act === "type" ? typed[field]?.text : now[field]
    story.push(`${act} ${field} "${text ?? "typed back"}"`)
  }
  return { now, typed, known: knownOf(now, held), drafts, story }
}

it("saves what the student typed, all of it and nothing else", () => {
  let [changed, untouched] = [0, 0]
  for (let seed = 1; seed <= 20_000; seed += 1) {
    const { now, typed, known, drafts, story } = playForm(createRandom(seed))
    const values = { ...known, ...textsOnForm(typed, known) }
    const opened = { ...known, ...textsTypedOver(typed, known) }
    const changes = changesToSave(values, { known, opened })

    const isNew = (field: Field) =>
      drafts[field]?.isChanged === true && !isSame(values[field], known[field])
    const why = `seed ${seed}: ${story.join(", ")}`
    // Never a question, nor a write, about nothing.
    expect(Object.keys(changes).length > 0, why).toBe(FIELDS.some(isNew))
    for (const field of FIELDS) {
      const after = changes[field] === undefined ? now[field] : changes[field]
      if (isNew(field)) {
        changed += 1
        expect(after ?? "", why).toBe(saved(values[field]))
      } else if (drafts[field]?.isChanged !== true) {
        untouched += 1
        expect(after ?? "", why).toBe(now[field])
      }
    }
  }
  // Both are really in these stories.
  expect(Math.min(changed, untouched)).toBeGreaterThan(5000)
})
