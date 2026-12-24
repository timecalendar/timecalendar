import { encodeHiddenEvents, parseHiddenEvents } from "./types"

it("gives the set back from its text", () => {
  const set = {
    uidHiddenEvents: ["a", "b"],
    namedHiddenEvents: ["Maths", "Physics"],
  }
  expect(parseHiddenEvents(encodeHiddenEvents(set))).toEqual(set)
})
