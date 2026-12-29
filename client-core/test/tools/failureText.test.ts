import { describe, expect, it } from "vitest"
import { addFailure, MOST_WITH_SEEDS } from "./failureText"

const failure = (
  seed: number,
  text: string | null = `Seed ${seed}: JOIN: a\n  sync {}`,
) => ({
  text,
  message: `JOIN: the sheet\nsays \`${seed}\``,
  again: `pnpm simulate --seed ${seed} --held`,
})
const addAll = (count: number, first = failure(0)) =>
  Array.from({ length: count }, (_, i) => failure(i + 1, null)).reduce(
    (written, one) => addFailure(written, one),
    addFailure(null, first),
  )

describe("the text of an issue about a broken rule", () => {
  it("shows the first script step by step, and names each other one", () => {
    expect(addAll(2)).toBe(
      [
        "A script of the account sync fails.",
        "",
        "```text",
        "Seed 0: JOIN: a",
        "  sync {}",
        "```",
        "",
        "Again: `pnpm simulate --seed 0 --held`",
        "",
        "The same rule breaks with these scripts too:",
        "",
        "- `pnpm simulate --seed 1 --held`: `JOIN: the sheet says 1`",
        "- `pnpm simulate --seed 2 --held`: `JOIN: the sheet says 2`",
        "",
      ].join("\n"),
    )
  })

  it("shows each next script that was made short", () => {
    expect(addFailure(addAll(1), failure(2))).toContain(
      [
        "- `pnpm simulate --seed 1 --held`: `JOIN: the sheet says 1`",
        "- `pnpm simulate --seed 2 --held`: `JOIN: the sheet says 2`",
        "",
        "```text",
        "Seed 2: JOIN: a",
        "  sync {}",
        "```",
        "",
      ].join("\n"),
    )
    const long = addFailure(addAll(1), failure(2, "x".repeat(70_000)))
    expect(long).toContain("(cut here)")
    expect(long.length).toBeLessThan(12_000)
  })

  it("shows the message of a first script that nobody made short", () => {
    expect(addFailure(null, failure(1, null))).toContain("says `1`")
  })

  it("stays short enough for an issue, and says that it does not name all", () => {
    const written = addAll(2000, failure(0, "x".repeat(70_000)))
    expect(written.length).toBeLessThanOrEqual(MOST_WITH_SEEDS)
    expect(written.length).toBeGreaterThan(MOST_WITH_SEEDS - 500)
    expect(written).toContain("(cut here)")
    expect(written.match(/and others/gu)).toHaveLength(1)
    expect(written.endsWith("- and others, which the run names.\n")).toBe(true)
  })
})
