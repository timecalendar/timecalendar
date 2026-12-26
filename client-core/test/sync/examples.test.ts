import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import file from "../../examples/sync.json"
import { ACCOUNT_LIMITS } from "../../src/limits"
import { utf8Bytes } from "../../src/classes/sha256"
import {
  type AnyChange,
  type AnyRecord,
  ERROR_STATUS,
  type ErrorAnswer,
  KINDS,
  REFUSAL_REASONS,
  type SyncAnswer,
  type SyncRequest,
} from "../../src/sync/contract"
import { normalizeSubjectKey } from "../../src/subjects"
import { EXAMPLES, EXCHANGES, SYNC_JSON } from "./examples"
import { deleteEventShowing, SHOWN_TASKS } from "./examples/shownTasks"
import { answerOf } from "./model"

const syncMessages = EXAMPLES.flatMap((example) =>
  example.route === "POST /v1/sync" && example.is !== "answer"
    ? [
        {
          name: example.name,
          request: example.request as SyncRequest<AnyChange>,
          answer: example.answer as SyncAnswer,
        },
      ]
    : [],
)
const changes = syncMessages.flatMap(({ request }) => request.changes)
const results = syncMessages.flatMap(({ answer }) => answer.results)
const records: AnyRecord[] = syncMessages.flatMap(({ answer }) => [
  ...answer.records,
])

const unique = (values: readonly string[]) => [...new Set(values)].toSorted()

describe("examples/sync.json", () => {
  it("holds the typed examples (pnpm run examples writes it)", () => {
    expect(file).toEqual(SYNC_JSON)
  })

  it("names each example once, and says what it shows", () => {
    const names = EXAMPLES.map(({ name }) => name)
    expect(unique(names)).toHaveLength(names.length)
    for (const { about } of EXAMPLES) expect(about).toMatch(/\.$/u)
  })

  it.each(EXCHANGES)(
    "follows the rules: $name",
    ({ before, request, answer }) => {
      expect(answerOf(before, request)).toEqual(answer)
    },
  )

  it.each(SHOWN_TASKS)(
    "deletes an event whose `tasks` holds %s",
    (_, tasks, isBack) => {
      const { before, request } = deleteEventShowing(tasks)
      const task = answerOf(before, request).records.find(
        ({ kind }) => kind === "task",
      )
      expect(task).toMatchObject({ deleted: true })
      expect(task && "discarded" in task).toBe(isBack)
    },
  )

  it.each(syncMessages)("is coherent: $name", ({ request, answer }) => {
    const sent = request.changes.slice(0, answer.results.length)
    expect(answer.results.map(({ id }) => id)).toEqual(sent.map(({ id }) => id))
    if (!answer.restart && !answer.more)
      expect(answer.results).toHaveLength(request.changes.length)
    if (answer.more)
      expect(
        answer.position > request.position || answer.results.length > 0,
      ).toBe(true)
    for (const [index, result] of answer.results.entries())
      if ("older" in result) {
        const names = Object.keys(sent[index]?.set ?? {})
        expect(names).toEqual(expect.arrayContaining([...(result.older ?? [])]))
      }
    if (request.epoch === null) expect(request.position).toBe(0)
    const versions = answer.records.map(({ version }) => version)
    expect(versions).toEqual(versions.toSorted((a, b) => a - b))
    for (const version of versions)
      expect(version).toBeLessThanOrEqual(answer.position)
    for (const { record } of answer.records) {
      expect(utf8Bytes(record).length).toBeGreaterThan(0)
      expect(utf8Bytes(record).length).toBeLessThanOrEqual(
        ACCOUNT_LIMITS.recordIdBytes,
      )
    }
  })

  it("shows every kind created and downloaded, and each deletable one deleted", () => {
    const kinds = Object.keys(KINDS).sort()
    const created = changes.filter(({ set }) => set).map(({ kind }) => kind)
    const live = records.filter(({ fields }) => fields).map(({ kind }) => kind)
    const deleted = records.filter((one) => one.deleted).map(({ kind }) => kind)
    expect(unique(created)).toEqual(expect.arrayContaining(kinds))
    expect(unique(live)).toEqual(expect.arrayContaining(kinds))
    expect(unique(deleted)).toEqual(
      expect.arrayContaining(["calendar", "personalEvent", "task"]),
    )
  })

  it.each(Object.entries(KINDS))("shows every field of %s", (kind, rules) => {
    const fields = records
      .filter((record) => record.kind === kind)
      .flatMap((record) => Object.keys(record.fields ?? {}))
    expect(unique(fields)).toEqual(expect.arrayContaining([...rules.fields]))
  })

  it("shows every result and every reason", () => {
    expect(unique(results.map(({ status }) => status))).toEqual([
      "gone",
      "merged",
      "ok",
      "older",
      "refused",
    ])
    const reasons = results.flatMap((result) =>
      "refused" in result ? (result.refused ?? []) : [],
    )
    expect(unique(reasons.map(({ reason }) => reason))).toEqual(
      REFUSAL_REASONS.toSorted(),
    )
  })

  it("shows every error with its status", () => {
    const errors = EXAMPLES.filter(({ status }) => status >= 400).map(
      ({ status, answer }) => {
        const { statusCode, code } = answer as ErrorAnswer
        expect(statusCode).toBe(status)
        return [code, status]
      },
    )
    expect(Object.fromEntries(errors)).toEqual(ERROR_STATUS)
  })

  it("shows an answer of every route", () => {
    const answered = EXAMPLES.filter(({ status }) => status === 200)
    expect(unique(answered.map(({ route }) => route))).toEqual([
      "DELETE /v1/account",
      "GET /v1/account",
      "GET /v1/client-configuration",
      "GET /v1/closed-accounts/{id}",
      "POST /v1/account",
      "POST /v1/account/calendar-matches",
      "POST /v1/account/sign-out-others",
      "POST /v1/sync",
    ])
  })

  it("shows a title of the school too long for a record id", () => {
    const long = records.find(({ record }) => record.startsWith("sha256:"))
    const title = long?.fields?.rawTitle as string
    expect(Array.from(title)).toHaveLength(1258)
    expect(utf8Bytes(normalizeSubjectKey(title)).length).toBeGreaterThan(512)
  })
})

describe("design.md", () => {
  const design = readFileSync(
    new URL("../../../docs/projects/cloud-sync/design.md", import.meta.url),
    "utf8",
  )

  it("shows the first example, word for word", () => {
    const section = design.split("### One sync\n")[1]?.split("\n### ")[0] ?? ""
    const samples = [...section.matchAll(/```json\n(.*?)```/gsu)].map(
      ([, sample = ""]) => JSON.parse(sample) as unknown,
    )
    expect(samples).toEqual([EXCHANGES[0]?.request, EXCHANGES[0]?.answer])
  })

  // Every name is in the document between backticks.
  it.each([
    ...Object.keys(ERROR_STATUS),
    ...REFUSAL_REASONS,
    ...Object.keys(KINDS),
    ...Object.values(KINDS).flatMap(({ fields }) => fields),
  ])("names %s", (name) => {
    expect(design).toContain(`\`${name}\``)
  })

  it.each(Object.entries(ERROR_STATUS))(
    "gives %s its status",
    (code, status) => {
      expect(design).toMatch(new RegExp(`\\| ${status} \\| \`${code}\``, "u"))
    },
  )
})
