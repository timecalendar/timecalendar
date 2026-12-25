import { describe, expect, it } from "vitest"
import { ALL_CASES } from "./allCases"
import { runCase } from "./runCase"

describe("the scripts written by hand", () => {
  it.each(ALL_CASES)("$name", async (one) => {
    const { failure, used } = await runCase(one)
    expect(failure).toBeNull()
    expect(used).toEqual(one.accepts)
  })
})
