import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { useWorkspaceSubjects } from "../business/useWorkspaceSubjects"
import {
  applyWorkspaceOverrides,
  collectDistinctSubjects,
  mergeVisibleEvents,
} from "../business/workspaceEvents"
import { collectUpcomingExams } from "../components/UpcomingExamsPanel/upcomingExams"
import { makeEventData, makeSynced } from "../testing/workspace"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"

// The version before cut titles and class ids at 300 characters. Timetables now
// hold them whole, and an edit keeps the key that the cut text gives, so that
// the old block, an old tab and this version all reach the same row.

const START = "Groupe ".repeat(50)
/** The code of the version before: it must not follow a change of this one. */
const asSavedBefore = (text: string) =>
  text.trim().length > 300 ? `${text.trim().slice(0, 299)}…` : text.trim()
const [FIRST, SECOND] = [`${START}A`, `${START}B`]
const CUT = asSavedBefore(FIRST)
const CUT_KEY = normalizeSubjectKey(CUT)

const RULE = { rawTitle: CUT, customColor: "#2E7D32", note: "PC" }
const NONE = {
  forcedUids: [],
  dismissedUids: [],
  forcedSubjects: [],
  dismissedSubjects: [],
}
const block = {
  calendars: [{ id: "c1", token: "token-one", name: "L3" }],
  eventCache: {
    "token-one": {
      syncedAt: "2026-12-11T10:00:00.000Z",
      events: [makeEventData({ uid: CUT, title: CUT })],
    },
  },
  subjects: { [CUT_KEY]: RULE },
  examOverrides: { ...NONE, forcedSubjects: [CUT_KEY] },
}

let backend: WorkspaceBackend
const state = () => useWorkspaceStore.getState()
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
/** Opens the page once more, after the version before saved `saved`. */
const visit = async (saved?: object) => {
  if (saved) localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(saved))
  await closeWorkspace()
  await openWorkspace(() => Promise.resolve({ ...backend, close: () => {} }))
}
/** The server sends one class per text, as its title and its id. */
const refresh = (...texts: string[]) =>
  workspaceActions.applySyncResults(
    [
      makeSynced(
        "token-one",
        "L3",
        texts.map((text) => makeEventData({ uid: text, title: text })),
      ),
    ],
    new Date().toISOString(),
  )
const raw = () =>
  mergeVisibleEvents(
    state().calendars,
    ({ token }) => state().eventCache[token]?.events ?? [],
  )
const events = () =>
  applyWorkspaceOverrides(raw(), state().subjects, state().examOverrides)
const subjects = () =>
  collectDistinctSubjects(raw(), state().subjects, state().examOverrides)

beforeEach(async () => {
  await closeWorkspace()
  localStorage.clear()
  backend = createMemoryBackend()
})

describe.each([
  ["cut", CUT],
  ["whole", FIRST],
  ["surrounded by spaces", `  ${FIRST} `],
])("a long title that is %s", (_, title) => {
  beforeEach(() => visit({ ...block, subjects: {}, examOverrides: NONE }))

  it("gives the key and the title that the version before saved", async () => {
    await workspaceActions.saveSubject({ rawTitle: title, note: "PC" })
    expect(state().subjects).toEqual({
      [CUT_KEY]: { rawTitle: CUT, note: "PC" },
    })
  })

  it("can be an exam as a whole subject", async () => {
    await refresh(title)
    expect(events()[0]?.type).toBe("cm")
    await workspaceActions.setEventExamStatus(events()[0]!, true, "subject")
    expect(state().examOverrides).toEqual({
      ...NONE,
      forcedSubjects: [CUT_KEY],
    })
    expect(events()[0]?.type).toBe("exam")
    // The subject already is one: this class needs no mark of its own.
    await workspaceActions.setEventExamStatus(events()[0]!, true, "occurrence")
    expect(state().examOverrides.forcedUids).toEqual([])
  })
})

describe("two titles that are the same once cut", () => {
  const custom = { color: "#2E7D32", subjectNote: "PC", type: "exam" }

  it("both show the edits, before and after a refresh", async () => {
    await visit(block)
    expect(events()).toMatchObject([custom])
    await refresh(FIRST, SECOND)
    expect(events()).toMatchObject([
      { ...custom, originalTitle: FIRST },
      { ...custom, originalTitle: SECOND },
    ])
    await visit()
    expect(events()).toMatchObject([custom, custom])
    expect(state().subjects).toEqual({ [CUT_KEY]: RULE })
  })

  it("are one subject everywhere", async () => {
    await visit(block)
    await refresh(FIRST, SECOND)
    expect(subjects()).toMatchObject([{ key: CUT_KEY, occurrences: 2 }])
    const { result } = renderHook(() => useWorkspaceSubjects(subjects()))
    expect(result.current.occurrencesOf(events()[1]!)).toBe(2)
    act(() => result.current.editSubjectOf(events()[1]!))
    expect(result.current.editingSubject?.key).toBe(CUT_KEY)
    const { subjectCounts } = collectUpcomingExams(
      events(),
      new Date("2026-12-14T00:00:00.000Z"),
    )
    expect([...subjectCounts]).toEqual([[CUT_KEY, 2]])
  })
})

describe("one row for the block, an open editor, an undo and an old tab", () => {
  const oldTabSaves = async (saved: object) => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(saved))
    window.dispatchEvent(
      new StorageEvent("storage", { key: LEGACY_STORAGE_KEY }),
    )
    await settle()
  }

  it("of a subject", async () => {
    await visit(block)
    // The editor opened before the refresh that brings the whole title.
    const [opened] = subjects()
    await refresh(FIRST)
    const { key, rawTitle } = opened!
    await workspaceActions.saveSubject({ key, rawTitle, note: "Tablette" })
    expect(events()).toMatchObject([{ subjectNote: "Tablette" }])

    const reset = await workspaceActions.resetSubject(subjects()[0]!.key)
    expect(events()).toMatchObject([{ isCustomized: false, type: "cm" }])
    await refresh(FIRST, SECOND)
    await reset?.undo()
    expect(state().subjects).toEqual({
      [CUT_KEY]: { ...RULE, note: "Tablette" },
    })

    const changed = { [CUT_KEY]: { ...RULE, note: "Old tab" } }
    await oldTabSaves({ ...block, subjects: changed })
    expect(state().subjects).toEqual(changed)
  })

  it("of an exam mark", async () => {
    await visit({
      ...block,
      examOverrides: { ...NONE, forcedUids: [CUT] },
    })
    expect(events()).toMatchObject([{ type: "exam" }])
    await refresh(FIRST, SECOND)
    // Two ids that are the same once cut share their mark, as before.
    expect(events()).toMatchObject([{ type: "exam" }, { type: "exam" }])
    await workspaceActions.setEventExamStatus(events()[1]!, false, "occurrence")
    expect(state().examOverrides).toEqual(NONE)
    await workspaceActions.markExamByUid(` ${FIRST} `)
    expect(state().examOverrides.forcedUids).toEqual([CUT])
    const dismissed = { ...NONE, dismissedUids: [CUT] }
    await oldTabSaves({ ...block, examOverrides: dismissed })
    expect(state().examOverrides).toEqual(dismissed)
  })
})

it("keeps the exam mark of an id too long for an account", async () => {
  // 300 characters at most, and above 512 bytes.
  const uid = "é".repeat(260)
  await visit({ ...block, examOverrides: { ...NONE, forcedUids: [uid] } })
  await refresh(uid)
  expect(events()).toMatchObject([{ type: "exam" }])
  await workspaceActions.clearExamByUid(uid)
  expect(events()).toMatchObject([{ type: "cm" }])
})
