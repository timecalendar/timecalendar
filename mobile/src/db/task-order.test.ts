import { placeTasks } from "./task-order"

// "a" is a task whose position is its name, "a?" one that has no position.
const task = (uuid: string) => ({
  uuid,
  position: uuid.endsWith("?") ? null : uuid,
})
const place = (rest: string, ...moved: [uuid: string, at?: number][]) =>
  placeTasks(
    rest.split(" ").filter(Boolean).map(task),
    moved.map(([uuid]) => task(uuid)),
    new Map(moved.map(([uuid, at]) => [uuid, at])),
  )
    .map(({ uuid }) => uuid)
    .join(" ")

it("puts a task where its position fits", () => {
  expect(place("a c", ["b"])).toBe("a b c")
  expect(place("b c", ["a"])).toBe("a b c")
  expect(place("a b", ["d"], ["c"])).toBe("a b c d")
  expect(place("a c?", ["b"])).toBe("a b c?")
  expect(place("a", ["c?"], ["b?"])).toBe("a c? b?")
})

it("does not sort the others again", () => {
  expect(place("c a b", ["d"])).toBe("c a b d")
  expect(place("c a d", ["b"])).toBe("c a b d")
  expect(place("z? b? a?", ["c?"])).toBe("z? b? a? c?")
})

it("puts a task back in its former place", () => {
  expect(place("z? m?", ["a?", 2])).toBe("z? a? m?")
  expect(place("c a", ["b", 2])).toBe("c b a")
  expect(place("b", ["c", 3], ["a", 1])).toBe("a b c")
  expect(place("", ["b?", 2], ["a?", 5])).toBe("b? a?")
})

it("follows the positions when the list changed since", () => {
  // It was first, and another device put "a" before it.
  expect(place("a c", ["b", 1])).toBe("a b c")
})
