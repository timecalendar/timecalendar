import { type Durations, judgeLoad, type Load } from "./sync-load-limits"

const times = (count: number, ms: number) =>
  Array.from({ length: count }, () => ms)
/** 100 durations, of which this many are slow. */
const withSlow = (slow: number, ms: number) => [
  ...times(slow, ms),
  ...times(100 - slow, 50),
]
const phase = (more: Partial<Durations> = {}): Durations => ({
  syncs: times(100, 50),
  imports: times(100, 90),
  refreshes: times(100, 30),
  ...more,
})
const load = (more: Partial<Load> = {}): Load => ({
  importsAlone: times(60, 70),
  steady: phase(),
  returns: Array.from({ length: 5 }, () => phase()),
  atOnce: phase(),
  connections: 1_000,
  returning: 1_000,
  errors: 0,
  stopped: 0,
  ...more,
})
const missed = (more: Partial<Load>) =>
  judgeLoad(load(more))
    .filter(({ isMet }) => !isMet)
    .map(({ what }) => what)

describe("the limits of the load", () => {
  it("are met by a server that answers in time", () => {
    expect(missed({})).toEqual([])
  })

  it.each<[string, Partial<Load>]>([
    ["imports alone", { importsAlone: times(59, 70) }],
    ["steady, imports", { steady: phase({ imports: times(59, 90) }) }],
    ["returns over seconds", { returns: times(4, 0).map(() => phase()) }],
    ["return in one instant, connections open at once", { connections: 999 }],
    ["errors", { errors: 1 }],
    ["servers that stopped", { stopped: 1 }],
    ["steady, 95% of syncs", { steady: phase({ syncs: withSlow(6, 500) }) }],
    [
      "steady, 95% of imports",
      { steady: phase({ imports: withSlow(6, 500) }) },
    ],
    ["steady, median import", { steady: phase({ imports: times(60, 171) }) }],
    ...(["syncs", "imports", "refreshes"] as const).flatMap(
      (kind): [string, Partial<Load>][] => [
        [
          // One bad return in five: the list of all of them is still good.
          `slowest of the returns alone, 95% of ${kind}`,
          {
            returns: times(5, 0).map((_, n) =>
              phase(n === 3 ? { [kind]: withSlow(6, 500) } : {}),
            ),
          },
        ],
        [
          `return in one instant, longest of ${kind}`,
          { atOnce: phase({ [kind]: withSlow(1, 10_000) }) },
        ],
      ],
    ),
  ])("say what is missed: %s", (what, more) => {
    expect(missed(more)).toEqual([what])
  })

  it("let one request in twenty be slow", () => {
    const slow = withSlow(5, 9_999)
    const all = phase({ syncs: slow, imports: slow, refreshes: slow })
    const returns = times(5, 0).map(() => all)
    expect(missed({ steady: all, returns, atOnce: all })).toEqual([])
  })

  it("are not met by what nobody measured", () => {
    const without = phase({ imports: [] })
    const returns = times(5, 0).map(() => without)
    expect(missed({ returns, atOnce: without })).toEqual([
      "returns over seconds, 95% of imports",
      "slowest of the returns alone, 95% of imports",
      "return in one instant, longest of imports",
    ])
  })

  it("compare the median import with the one alone, in milliseconds", () => {
    // 100 ms more, on a quick import and on a slow one.
    for (const alone of [20, 300])
      expect(
        missed({
          importsAlone: times(60, alone),
          steady: phase({ imports: times(60, alone + 100) }),
        }),
      ).toEqual([])
  })

  it("judge the five returns together, and each one alone", () => {
    // Four good ones do not hide a very bad one.
    const bad = phase({ syncs: times(100, 1_400) })
    const good = [phase(), phase(), phase(), phase()]
    expect(missed({ returns: [...good, bad] })).toEqual([
      "returns over seconds, 95% of syncs",
      "slowest of the returns alone, 95% of syncs",
    ])
  })
})
