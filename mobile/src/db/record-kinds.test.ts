/** @jest-environment ./jest/node-environment.js */

import { clientOf } from "@/test-support/app-database"

import { db } from "."
import {
  ID_PADDING,
  isUsableCopy,
  readClassCopy,
  readTaskOwner,
} from "./record-kinds"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")

describe("the blanks around an id", () => {
  it("are the ones that trim() removes, and no other", () => {
    const blanks = Array.from({ length: 0x1_0000 }, (_, code) =>
      String.fromCharCode(code),
    ).filter((character) => character.trim() === "")
    expect([...ID_PADDING].toSorted()).toEqual(blanks.toSorted())
  })

  it("are removed by SQLite too", () => {
    for (const blank of ID_PADDING)
      expect(
        clientOf(db).getFirstSync(
          "SELECT trim(?, ?) AS id",
          `${blank}e${blank}1${blank}`,
          ID_PADDING,
        ),
      ).toEqual({ id: `e${blank}1` })
  })
})

describe("a saved text", () => {
  it.each([
    ["not JSON", "{"],
    ["not an object", "true"],
    ["a list", "[]"],
    ["null", "null"],
    ["an id of another type", '{"uid":1}'],
    ["a key that is an object", '{"titleKey":{"toString":0}}'],
    ["a twin of another type", '{"hadTwin":"no"}'],
  ])("of a class is damaged, not absent: %s", (_, text) => {
    expect(readClassCopy(text)).toBe("damaged")
    expect(readTaskOwner(`{"class":${text}}`)).toBe("damaged")
  })

  it.each([
    "{",
    "true",
    "{}",
    '{"personalEvent":1}',
    '{"personalEvent":"  "}',
    '{"classId":null}',
    // Two owners: nothing says which one is right.
    '{"classId":"p","personalEvent":"p"}',
    '{"class":{},"personalEvent":"p"}',
    '{"class":{},"classId":"p"}',
  ])("of an owner is damaged: %s", (text) =>
    expect(readTaskOwner(text)).toBe("damaged"),
  )

  it("of a class gives way to a new copy without an id or a start", () => {
    const start = "2026-10-05T06:00:00Z"
    expect(isUsableCopy({ uid: "C-1", start })).toBe(true)
    for (const copy of [
      undefined,
      {},
      { uid: "C-1" },
      { uid: "C-1", start: "bad" },
      { uid: " ", start },
      { title: "Droit", start },
    ])
      expect(isUsableCopy(copy)).toBe(false)
  })

  it("is read when it is right, and absent when there is none", () => {
    const saved = { uid: "C-1", title: null, hadTwin: false, later: 1 }
    expect(readClassCopy(JSON.stringify(saved))).toEqual(saved)
    expect(readTaskOwner(JSON.stringify({ class: saved }))).toEqual({
      class: saved,
    })
    expect(readTaskOwner('{"classId":"C-1"}')).toEqual({ classId: "C-1" })
    expect(readClassCopy(null)).toBeNull()
    expect(readTaskOwner(null)).toBeNull()
  })
})
