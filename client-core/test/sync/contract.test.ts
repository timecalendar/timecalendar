import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import {
  ACCOUNT_LIMITS,
  CALENDAR_NAME_MAX_LENGTH,
  SUBJECT_NOTE_MAX_LENGTH,
  SUBJECT_TITLE_MAX_LENGTH,
} from "../../src/limits"
import { normalizeSubjectKey } from "../../src/subjects"
import {
  type Change,
  getNotInAccount,
  getPerson,
  getSubjectRecordId,
  getSupportCode,
  isKnownKind,
  type KnownRecord,
  type QueueRow,
} from "../../src/sync/contract"

const recordOf = (title: string) =>
  getSubjectRecordId(normalizeSubjectKey(title))

describe("the record id of a subject", () => {
  it("is its key", () => {
    expect(recordOf("  Algèbre  Linéaire ")).toBe(
      normalizeSubjectKey("Algèbre linéaire"),
    )
  })

  it("is a fingerprint above 512 bytes, counted in UTF-8", () => {
    expect(recordOf("a".repeat(512))).toBe("a".repeat(512))
    for (const title of ["a".repeat(513), "é".repeat(257)]) {
      const key = normalizeSubjectKey(title)
      const digest = createHash("sha256").update(key).digest("hex")
      expect(recordOf(title)).toBe(`sha256:${digest}`)
    }
  })

  it("does not exist for a blank title", () => {
    expect(recordOf("  ")).toBeNull()
  })
})

it("accepts in the account whatever a screen accepts", () => {
  const { calendar, subject } = ACCOUNT_LIMITS.texts
  expect(calendar.name).toBeGreaterThanOrEqual(CALENDAR_NAME_MAX_LENGTH)
  expect(subject.title).toBeGreaterThanOrEqual(SUBJECT_TITLE_MAX_LENGTH)
  expect(subject.note).toBeGreaterThanOrEqual(SUBJECT_NOTE_MAX_LENGTH)
})

it("writes the support code of an account", () => {
  expect(getSupportCode("0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02")).toBe(
    "0D52-1F3A",
  )
})

it("names a person by a fingerprint of the login", () => {
  const issuer = "https://sso.example.org/realms/é"
  const digest = createHash("sha256").update(`${issuer}\nabc`).digest("hex")
  expect(getPerson(issuer, "abc")).toBe(digest.slice(0, 32))
})

it("knows its own kinds only", () => {
  expect(isKnownKind("task")).toBe(true)
  expect(isKnownKind("grade")).toBe(false)
  expect(isKnownKind("toString")).toBe(false)
})

describe("what is not in the account yet", () => {
  const row = (id: string, rest: Partial<QueueRow> = {}): QueueRow => ({
    kind: "task",
    record: "a",
    id,
    action: "set",
    fields: ["text"],
    at: "2026-10-04T08:55:02Z",
    seen: 1,
    replaces: [],
    accepted: null,
    refused: [],
    ...rest,
  })

  it("counts items, not edits", () => {
    const refused = [{ field: "text", reason: "too_long" as const }]
    const queue = [
      row("1"),
      row("2", { fields: ["done"] }),
      row("3", { fields: ["text"], refused }),
      row("4", { record: "b", refused }),
      row("5", { record: "c", accepted: 12 }),
      row("6", { kind: "subject", record: "a" }),
    ]
    expect(getNotInAccount(queue)).toEqual({
      waiting: [
        { kind: "task", record: "a" },
        { kind: "subject", record: "a" },
      ],
      refused: [
        { kind: "task", record: "a" },
        { kind: "task", record: "b" },
      ],
      count: 3,
    })
  })

  it("is empty for an empty queue", () => {
    expect(getNotInAccount([])).toEqual({ waiting: [], refused: [], count: 0 })
  })
})

// The Typecheck step proves these: an error that disappears is an error.
export const REFUSED_BY_THE_TYPES = (): readonly (Change | KnownRecord)[] => {
  const change = { id: "1", record: "a", at: null, seen: 0 }
  const live = { record: "a", version: 1 }
  return [
    // @ts-expect-error a subject is never deleted
    { ...change, kind: "subject", delete: true },
    // @ts-expect-error a mark on a date is never deleted: it says that it is shown
    { ...change, kind: "dateMark", delete: true },
    // @ts-expect-error a colour of an event cannot be cleared
    { ...change, kind: "personalEvent", set: { color: null } },
    // @ts-expect-error a task has no title
    { ...change, kind: "task", set: { title: "Rendre le TP" } },
    // @ts-expect-error only a calendar has a link
    { ...change, kind: "task", set: { done: true }, link: "token" },
    // @ts-expect-error a change sets or deletes
    { ...change, kind: "task", set: { done: true }, delete: true },
    // @ts-expect-error a live calendar says what the server knows about it
    { ...live, kind: "calendar", fields: { name: "Mon L3" } },
    // @ts-expect-error only a calendar is merged
    { ...live, kind: "task", deleted: true, mergedInto: "b" },
  ]
}
