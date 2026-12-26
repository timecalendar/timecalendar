import { describe, expect, it } from "vitest"
import {
  isRemoval,
  pickIn,
  scopeOf,
  scopesOf,
  type SeriesAnswer,
  type SeriesQuestion,
  type SeriesScope,
} from "../src/events"

const scope = (answer: SeriesAnswer, dates: number): SeriesScope => ({
  answer,
  dates,
  tasks: 0,
})
const WHICH: SeriesQuestion = {
  ask: "choose",
  answers: [scope("this", 1), scope("all", 14)],
  hasDatesThatStay: false,
}
const confirm = (
  sentence: "changeFollowing" | "deleteFollowing",
): SeriesQuestion => {
  const asked = {
    ask: "confirm",
    ...scope("following", 10),
    hasDatesThatStay: false,
  } as const
  return sentence === "deleteFollowing"
    ? { ...asked, sentence, deleted: 9 }
    : { ...asked, sentence }
}
const NOTHING: SeriesQuestion = {
  ask: "nothing",
  ...scope("all", 1),
  sentence: null,
}

describe("the answers of a question", () => {
  it("are those that it offers, in their order", () => {
    expect(scopesOf(WHICH).map(({ answer }) => answer)).toEqual(["this", "all"])
    expect(scopeOf(WHICH, "all")?.dates).toBe(14)
    expect(scopeOf(WHICH, "following")).toBeUndefined()
  })

  it("is the only one of a question without a choice", () => {
    expect(scopesOf(confirm("changeFollowing"))).toHaveLength(1)
    expect(pickIn(confirm("changeFollowing"))).toBe("following")
    expect(pickIn(NOTHING)).toBe("all")
  })

  it("starts on the first, and keeps the one that was picked while it is offered", () => {
    expect(pickIn(WHICH)).toBe("this")
    expect(pickIn(WHICH, "all")).toBe("all")
    expect(pickIn(WHICH, "following")).toBe("this")
  })
})

it("deletes when the student deletes, or ends the series", () => {
  expect(isRemoval(WHICH, "remove")).toBe(true)
  expect(isRemoval(WHICH, "change")).toBe(false)
  expect(isRemoval(confirm("deleteFollowing"), "change")).toBe(true)
  expect(isRemoval(confirm("changeFollowing"), "change")).toBe(false)
})
