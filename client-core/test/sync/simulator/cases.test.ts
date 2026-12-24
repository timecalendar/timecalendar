import { describe, expect, it } from "vitest"
import { CASES } from "./cases"
import { runCase } from "./runCase"

describe("the scripts written by hand", () => {
  it.each(CASES)("$name", async (one) => {
    const { failure, used } = await runCase(one)
    expect(failure).toBeNull()
    expect(used).toEqual(one.accepts)
  })
})
