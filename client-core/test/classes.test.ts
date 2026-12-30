import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import * as classes from "../src/classes"
import { sha256Hex } from "../src/classes/sha256"
import { describeClassExamples } from "./classExamples"

describeClassExamples("the shared rules for a class", classes)

const nodeSha256 = (text: string) =>
  createHash("sha256").update(text, "utf8").digest("hex")

/** Numbers that look random and are the same at every run. */
function randomNumbers(seed: number) {
  let state = seed
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

describe("SHA-256", () => {
  it.each([
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    [
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    ],
  ])("gives the published value of %j", (text, hash) => {
    expect(sha256Hex(text)).toBe(hash)
  })

  it("agrees with Node for every length around a block", () => {
    for (let length = 0; length <= 200; length += 1) {
      const text = "a".repeat(length)
      expect(sha256Hex(text)).toBe(nodeSha256(text))
    }
  })

  it("agrees with Node on any character, half emojis included", () => {
    const random = randomNumbers(20_261_223)
    const limits = [0x80, 0x800, 0x10000, 0x110000]
    for (let run = 0; run < 1000; run += 1) {
      const text = Array.from({ length: random(300) }, () =>
        String.fromCodePoint(random(limits[random(4)] ?? 1)),
      ).join("")
      expect(sha256Hex(text)).toBe(nodeSha256(text))
    }
  })
  it("agrees with Node on large inputs beyond the reusable buffer", () => {
    const huge = "Modélisation 😀 ".repeat(6000)
    expect(sha256Hex(huge)).toBe(nodeSha256(huge))
  })
})

describe("the key of a record", () => {
  it("reports whether a class can be keyed without hashing", () => {
    const start = "2026-10-05T06:00:00Z"
    expect(classes.hasClassMarkKey({ uid: "1", title: "Math", start })).toBe(
      true,
    )
    expect(classes.hasClassMarkKey({ uid: "   ", title: "Math", start })).toBe(
      false,
    )
    expect(
      classes.hasClassMarkKey({ uid: "1", title: "Math", start: "not-a-date" }),
    ).toBe(false)
  })

  it("is never the same for a class and for an id alone", () => {
    const start = "2026-10-05T06:00:00Z"
    const key = classes.getClassMarkKey({ uid: "1", title: "Math", start })
    for (const id of [`1\nmath\n${start}`, `class\n1\nmath\n${start}`])
      expect(classes.getIdOnlyMarkKey(id)).not.toBe(key)
  })
})

describe("the timetable", () => {
  const event = {
    uid: "C-1",
    title: "Algèbre",
    start: "2026-10-05T06:00:00Z",
  }

  it("is read once, whatever the number of classes to find", () => {
    let reads = 0
    const watched = Array.from({ length: 200 }, (_, rank) => {
      const twin = { ...event, uid: `C-${rank}`, location: `B${rank}` }
      return new Proxy(twin, {
        get(target, field) {
          reads += 1
          return Reflect.get(target, field) as unknown
        },
      })
    })
    const timetable = classes.indexTimetable(watched, [])
    const [first] = watched
    if (!first) throw new Error("No class")
    const copy = classes.copyClass(first, timetable)
    reads = 0
    for (const uid of ["C-1", "gone"]) {
      for (const location of ["B1", "B2", "gone"])
        classes.findClass({ ...copy, uid, location }, timetable)
    }
    expect(reads).toBe(0)
  })

  it("keeps the events as they are", () => {
    const frozen = Object.freeze({ ...event, color: "#FF0000" })
    const timetable = classes.indexTimetable([frozen], [])
    const copy = classes.copyClass(frozen, timetable)
    expect(classes.findClass(copy, timetable)?.events[0]).toBe(frozen)
  })

  it("finds nothing for a copy that is not an object", () => {
    const timetable = classes.indexTimetable([event], [])
    for (const copy of ["oops", 1, true])
      expect(classes.findClass(copy as never, timetable)).toBeNull()
  })

  it("finds nothing for a copy that holds other types", () => {
    const timetable = classes.indexTimetable([event], [])
    const damaged = { uid: 1, title: [], titleKey: {}, start: 5, hadTwin: "no" }
    expect(
      classes.findClass(damaged as unknown as classes.SavedClass, timetable),
    ).toBeNull()
  })
})
