import { describe, expect, it } from "vitest"
import {
  type EventFormValues,
  type HeldFields,
  knownOf,
  textsOnForm,
  textsToShow,
  TIME_FIELDS,
  type TypedTexts,
  withFieldsHeld,
  withFieldsLeft,
  withTextTyped,
} from "../src/events"

const eventNamed = (title: string): EventFormValues => ({
  title,
  startsAt: new Date("2026-10-23T16:00Z"),
  endsAt: new Date("2026-10-23T17:30Z"),
  color: "#E91E63",
  location: "Gymnase",
  description: "",
})

/** The title of the event, what the student types, and where they are. */
type Step = { now: string } | { type: string } | "enter" | "leave"

function play(steps: readonly Step[]): string {
  let now = eventNamed("Basket")
  let typed: TypedTexts = {}
  let held: HeldFields = {}
  for (const step of steps) {
    if (step === "enter") held = withFieldsHeld(held, ["title"], now)
    else if (step === "leave") held = withFieldsLeft(held, ["title"])
    else if ("now" in step) now = eventNamed(step.now)
    else typed = withTextTyped(typed, "title", step.type, knownOf(now, held))
  }
  return textsOnForm(typed, knownOf(now, held)).title
}

describe("a text of an open form", () => {
  it.each<[string, Step[], string]>([
    ["follows its event", [{ now: "Match" }], "Match"],
    ["stays as it was typed", [{ type: "Final" }, { now: "Match" }], "Final"],
    ["stays empty when it was emptied", [{ type: "" }, { now: "Match" }], ""],
    [
      "follows once it is typed back",
      [{ type: "Final" }, { type: "Basket" }, { now: "Match" }],
      "Match",
    ],
    [
      "stays when the event comes to it and leaves",
      [{ type: "Match" }, { now: "Match" }, { now: "Final" }],
      "Match",
    ],
    [
      "stays with the first text, typed over the one of now",
      [{ now: "Match" }, { type: "Basket" }, { now: "Final" }],
      "Basket",
    ],
    ["does not change under the hand", ["enter", { now: "Match" }], "Basket"],
    ["follows once it is left", ["enter", { now: "Match" }, "leave"], "Match"],
    [
      "follows once it is left as it was found",
      ["enter", { now: "Match" }, { type: "B" }, { type: "Basket" }, "leave"],
      "Match",
    ],
    [
      "waits from the first time that the student went in",
      ["enter", { now: "Match" }, "enter"],
      "Basket",
    ],
  ])("%s", (_, steps, expected) => {
    expect(play(steps)).toBe(expected)
  })

  it("leaves the other fields as the event has them", () => {
    const known = eventNamed("Basket")
    const typed = withTextTyped({}, "location", "Stade", known)
    const texts = textsOnForm(typed, known)
    expect(texts).toEqual({
      title: "Basket",
      color: "#E91E63",
      location: "Stade",
      description: "",
    })
    expect(textsToShow(texts, known)).toEqual(["location"])
  })

  it("holds the start and the end together, and only them", () => {
    const before = eventNamed("Basket")
    const now = {
      ...eventNamed("Match"),
      endsAt: new Date("2026-10-23T18:00Z"),
    }
    const held = withFieldsHeld({}, TIME_FIELDS, before)
    expect(knownOf(now, held)).toEqual({ ...now, endsAt: before.endsAt })
    expect(knownOf(now, withFieldsLeft(held, TIME_FIELDS))).toEqual(now)
  })
})
