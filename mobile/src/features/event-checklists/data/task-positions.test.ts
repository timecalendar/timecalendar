import {
  planLast,
  planOrder,
  positionBetween,
  type Positioned,
  spreadPositions,
} from "./task-positions"

const listOf = (...positions: (string | null)[]): Positioned[] =>
  positions.map((position, index) => ({ uuid: `t${index + 1}`, position }))

/** The order of the tasks once a plan is written. */
function apply(
  list: readonly Positioned[],
  { repairs, moves }: ReturnType<typeof planOrder>,
) {
  const positions = new Map(list.map(({ uuid, position }) => [uuid, position]))
  for (const { uuid, position } of [...repairs, ...moves])
    positions.set(uuid, position)
  return [...positions]
    .sort(([, a], [, b]) => (a! < b! ? -1 : 1))
    .map(([uuid]) => uuid)
}

describe("positionBetween", () => {
  it.each([
    [null, null],
    [null, "V"],
    ["V", null],
    ["V", "W"],
    ["V", "V1"],
    ["Az", "B"],
    [null, "01"],
    ["zzzz", null],
    ["A", "A01"],
  ])("fits between %s and %s", (before, after) => {
    const position = positionBetween(before, after)
    expect(position).toMatch(/^[0-9A-Za-z]{1,128}$/u)
    if (before) expect(before < position!).toBe(true)
    if (after) expect(position! < after).toBe(true)
  })

  it.each([
    ["V", "V"],
    ["W", "V"],
    ["A", "A0"],
    [null, "0"],
    ["z".repeat(128), null],
  ])("finds no room between %s and %s", (before, after) => {
    expect(positionBetween(before, after)).toBeNull()
  })

  it("stays short after 3,000 tasks added at the end", () => {
    let last = planLast([]).position
    for (let i = 0; i < 3000; i++) {
      const next = positionBetween(last, null)!
      expect(last < next).toBe(true)
      last = next
    }
    expect(last.length).toBeLessThanOrEqual(4)
  })
})

it("spreads any number of positions in order", () => {
  for (const count of [0, 1, 2, 500, 5000]) {
    const positions = spreadPositions(count)
    expect(new Set(positions).size).toBe(count)
    expect([...positions].sort()).toEqual(positions)
  }
})

describe("planOrder", () => {
  it("moves one task by writing that task only", () => {
    const list = listOf("A", "B", "C", "D")
    const plan = planOrder(list, ["t1", "t4", "t2", "t3"])
    expect(plan.repairs).toEqual([])
    expect(plan.moves.map(({ uuid }) => uuid)).toEqual(["t4"])
    expect(apply(list, plan)).toEqual(["t1", "t4", "t2", "t3"])
  })

  it("writes nothing when nothing moved", () => {
    expect(planOrder(listOf("A", "B"), ["t1", "t2"])).toEqual({
      repairs: [],
      moves: [],
    })
  })

  it.each([
    ["tasks that never had one", listOf(null, null, null)],
    ["one that never had one", listOf("A", "B", null)],
    ["equal positions", listOf("A", "A", "B")],
    ["an order changed by an older version", listOf("C", "A", "B")],
  ])("gives new positions first: %s", (_, list) => {
    const target = ["t1", "t3", "t2"]
    const plan = planOrder(list, target)
    // In the order that was shown: an undo goes back to it.
    expect(plan.repairs.map(({ uuid }) => uuid)).toEqual(["t1", "t2", "t3"])
    expect(plan.moves).toHaveLength(1)
    expect(apply(list, plan)).toEqual(target)
  })

  it("gives new positions first when there is no room left", () => {
    const list = listOf("A", "A0", "B", "C")
    const plan = planOrder(list, ["t1", "t4", "t2", "t3"])
    expect(plan.repairs).toHaveLength(4)
    expect(plan.moves.map(({ uuid }) => uuid)).toEqual(["t4"])
    expect(apply(list, plan)).toEqual(["t1", "t4", "t2", "t3"])
  })

  it("gives the order asked for, whatever it is", () => {
    let seed = 7
    const random = (max: number) => {
      seed = (seed * 48_271) % 2_147_483_647
      return seed % max
    }
    let list = listOf("A", "B", "C", "D", "E", "F", "G", "H")
    for (let turn = 0; turn < 500; turn++) {
      const target = list.map(({ uuid }) => uuid)
      const [moved] = target.splice(random(target.length), 1)
      target.splice(random(target.length + 1), 0, moved!)
      const plan = planOrder(list, target)
      expect(apply(list, plan)).toEqual(target)
      const next = new Map(
        [...list, ...plan.repairs, ...plan.moves].map((task) => [
          task.uuid,
          task.position,
        ]),
      )
      list = target.map((uuid) => ({ uuid, position: next.get(uuid)! }))
    }
  })
})

describe("planLast", () => {
  it("comes after the last one", () => {
    expect(planLast([]).position).toMatch(/^[0-9A-Za-z]+$/u)
    const { repairs, position } = planLast(listOf("A", "B"))
    expect(repairs).toEqual([])
    expect(position > "B").toBe(true)
  })

  it("gives the others a position first when they have none", () => {
    const { repairs, position } = planLast(listOf(null, null))
    expect(repairs.map(({ uuid }) => uuid)).toEqual(["t1", "t2"])
    expect(repairs.every((task) => task.position! < position)).toBe(true)
  })
})
