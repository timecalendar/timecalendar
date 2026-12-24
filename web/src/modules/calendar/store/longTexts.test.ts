import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { collectHiddenNames } from "../business/hiddenClasses"
import { useWorkspaceSubjects } from "../business/useWorkspaceSubjects"
import {
  collectDistinctSubjects,
  mergeVisibleEvents,
} from "../business/workspaceEvents"
import { collectUpcomingExams } from "../components/UpcomingExamsPanel/upcomingExams"
import type { WorkspaceEvent } from "../types"
import { makeEventData, makeSynced, readEvents } from "../testing/workspace"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import type { SaveSubjectInput } from "./workspaceEdits"

// The versions before cut titles and class ids at 300 characters. Timetables now
// hold them whole. A mark on a class keeps the key of the cut id. A subject has
// the key of its whole title, and takes what was saved under the cut one.

const START = "Groupe ".repeat(50)
/** The code of the version before: it must not follow a change of this one. */
const asSavedBefore = (text: string) =>
  text.trim().length > 300 ? `${text.trim().slice(0, 299)}…` : text.trim()
const [FIRST, SECOND] = [`${START}A`, `${START}B`]
const CUT = asSavedBefore(FIRST)
const CUT_KEY = normalizeSubjectKey(CUT)
const FIRST_KEY = normalizeSubjectKey(FIRST)
const SECOND_KEY = normalizeSubjectKey(SECOND)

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
let refreshes = 0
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
    // The store keeps the one it has when another is not newer, or in the future.
    new Date(Date.now() - 60_000 + ++refreshes).toISOString(),
  )
const raw = () =>
  mergeVisibleEvents(
    state().calendars,
    ({ token }) => state().eventCache[token]?.events ?? [],
  )
const events = readEvents
const mark = (event: WorkspaceEvent, isExam: boolean) =>
  workspaceActions.setEventExamStatus(event, isExam, "occurrence")
const subjects = () =>
  collectDistinctSubjects(raw(), state().subjects, state().examOverrides)

beforeEach(async () => {
  await closeWorkspace()
  localStorage.clear()
  backend = createMemoryBackend()
})

describe.each([
  ["cut", CUT, CUT],
  ["whole", FIRST, FIRST],
  ["surrounded by spaces", `  ${FIRST} `, FIRST],
])("a long title that is %s", (_, title, kept) => {
  const key = normalizeSubjectKey(kept)
  beforeEach(() => visit({ ...block, subjects: {}, examOverrides: NONE }))

  it("is saved as it is, under its own key", async () => {
    await workspaceActions.saveSubject({ rawTitle: title, note: "PC" })
    expect(state().subjects).toEqual({
      [key]: { rawTitle: kept, note: "PC" },
    })
  })

  it("can be an exam as a whole subject", async () => {
    await refresh(title)
    expect(events()[0]?.type).toBe("cm")
    await workspaceActions.setEventExamStatus(events()[0]!, true, "subject")
    expect(state().examOverrides).toEqual({
      ...NONE,
      forcedSubjects: [key],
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
    expect(state().subjects).toEqual({
      [CUT_KEY]: RULE,
      [FIRST_KEY]: { ...RULE, rawTitle: FIRST },
      [SECOND_KEY]: { ...RULE, rawTitle: SECOND },
    })
  })

  it("are two subjects everywhere", async () => {
    await visit(block)
    expect(subjects()).toMatchObject([{ key: CUT_KEY, occurrences: 1 }])
    await refresh(FIRST, SECOND)
    // The row of the cut title is kept, and is not one more subject.
    expect(subjects().map(({ key }) => key)).toEqual([FIRST_KEY, SECOND_KEY])
    const { result } = renderHook(() => useWorkspaceSubjects(subjects()))
    expect(result.current.occurrencesOf(events()[1]!)).toBe(1)
    act(() => result.current.editSubjectOf(events()[1]!))
    expect(result.current.editingSubject?.key).toBe(SECOND_KEY)
    const { subjectCounts } = collectUpcomingExams(
      events(),
      new Date("2026-12-14T00:00:00.000Z"),
    )
    expect([...subjectCounts]).toEqual([
      [FIRST_KEY, 1],
      [SECOND_KEY, 1],
    ])
  })

  it("each keep their own edits, and what one cleared stays cleared", async () => {
    await visit(block)
    await refresh(FIRST)
    await workspaceActions.saveSubject({ rawTitle: FIRST, note: "" })
    await refresh(FIRST, SECOND)
    await workspaceActions.saveSubject({ rawTitle: SECOND, note: "Second" })
    await refresh(FIRST, SECOND)
    expect(events().map(({ subjectNote }) => subjectNote)).toEqual([
      undefined,
      "Second",
    ])
    expect(state().subjects[CUT_KEY]).toEqual(RULE)
  })

  it("stay hidden, and are the ones that the list names", async () => {
    await visit(block)
    await workspaceActions.hideClass(events()[0]!, "subject")
    const names = () =>
      collectHiddenNames(state().hiddenSubjects, subjects()).map(
        ({ key, title }) => [key, title],
      )
    expect(names()).toEqual([[CUT_KEY, CUT]])
    await refresh(FIRST, SECOND)
    const both = new Set([FIRST_KEY, SECOND_KEY])
    expect(new Set(names().map(([key]) => key))).toEqual(both)
    await refresh()
    expect(new Set(names().map(([key]) => key))).toEqual(both)
    expect(names().map(([, title]) => title)).toEqual([CUT, CUT])
  })

  it("take nothing from a timetable that was not refreshed", async () => {
    await visit(block)
    await refresh(CUT)
    expect(Object.keys(state().subjects)).toEqual([CUT_KEY])
    expect(events()).toMatchObject([custom])
  })

  it("leave the form open on what the student is typing", async () => {
    await visit(block)
    const { result, rerender } = renderHook(() =>
      useWorkspaceSubjects(subjects()),
    )
    act(() => result.current.editSubjectOf(events()[0]!))
    await refresh(FIRST)
    rerender()
    expect(result.current.editingSubject).toMatchObject({ key: CUT_KEY })
    act(() => result.current.stopEditing())
    expect(result.current.editingSubject).toBeNull()
  })
})

describe("the block, an open editor, an undo and an old tab all reach", () => {
  const oldTabSaves = async (saved: object) => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(saved))
    window.dispatchEvent(
      new StorageEvent("storage", { key: LEGACY_STORAGE_KEY }),
    )
    await settle()
  }

  it("the copies of a subject", async () => {
    const notes = () => events().map(({ subjectNote }) => subjectNote)
    await visit(block)
    // The editor opened before the refresh that brings the whole title.
    const [opened] = subjects()
    await refresh(FIRST)
    const { key, rawTitle } = opened!
    await workspaceActions.saveSubject({ key, rawTitle, note: "Tablette" })
    expect(events()).toMatchObject([{ subjectNote: "Tablette" }])

    // An edit made before the second copy, taken back after it.
    const reset = await workspaceActions.resetSubject(opened!.key)
    expect(events()).toMatchObject([{ isCustomized: false, type: "cm" }])
    await refresh(FIRST, SECOND)
    await reset?.undo()
    expect(notes()).toEqual(["Tablette", "Tablette"])

    await workspaceActions.saveSubject({ rawTitle: SECOND, note: "Second" })
    const changed = { [CUT_KEY]: { ...RULE, note: "Old tab" } }
    await oldTabSaves({ ...block, subjects: changed })
    // The second one has an edit of its own since.
    expect(notes()).toEqual(["Old tab", "Second"])
  })

  it("a subject that had no edit when the editor opened", async () => {
    await visit({ ...block, subjects: {}, examOverrides: NONE })
    const [opened] = subjects()
    await refresh(FIRST, SECOND)
    const { key, rawTitle } = opened!
    const input = { key, rawTitle, note: "Tablette" }
    const notes = () => [
      events().map(({ subjectNote }) => subjectNote),
      subjects().map(({ rawTitle: title, rule }) => [title, rule?.note]),
    ]
    const saved = await workspaceActions.saveSubject(input)
    await saved?.undo()
    expect(notes()[0]).toEqual([undefined, undefined])
    await workspaceActions.saveSubject(input)
    await visit()
    expect(notes()).toEqual([
      ["Tablette", "Tablette"],
      [
        [FIRST, "Tablette"],
        [SECOND, "Tablette"],
      ],
    ])
  })

  it("a subject that an old tab edits first", async () => {
    await visit({ ...block, subjects: {}, examOverrides: NONE })
    await refresh(FIRST)
    await oldTabSaves(block)
    expect(events()).toMatchObject([{ subjectNote: "PC", type: "exam" }])
    expect(state().subjects[FIRST_KEY]?.rawTitle).toBe(FIRST)
  })

  it("one mark of a class", async () => {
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
    await mark(events()[0]!, true)
    expect(state().examOverrides.forcedUids).toEqual([CUT])
    const dismissed = { ...NONE, dismissedUids: [CUT] }
    await oldTabSaves({ ...block, examOverrides: dismissed })
    expect(state().examOverrides).toEqual(dismissed)
  })
})

describe("a timetable that the full storage did not save shows", () => {
  /** What no longer fits: the timetables, or any row at all. */
  let full: "timetables" | "all" | null
  const show = (saved: object = {}) => {
    const { transaction } = backend
    backend.transaction = (work) =>
      transaction((tables) =>
        work({
          ...tables,
          save: async (writes, history) => {
            const added = [...writes].filter(([, rows]) =>
              [...rows.values()].some((row) => row !== null),
            )
            if (added.some(([table]) => full === "all" || full === table))
              throw new DOMException("full", "QuotaExceededError")
            await tables.save(writes, history)
          },
        }),
      )
    return visit({ ...block, subjects: {}, examOverrides: NONE, ...saved })
  }
  const notes = () => events().map(({ subjectNote }) => subjectNote)
  const listed = () => subjects().map(({ key, rule }) => [key, rule?.note])

  beforeEach(() => {
    full = null
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("the first note of a subject, until it is taken back", async () => {
    await show()
    const [opened] = subjects()
    full = "timetables"
    await refresh(FIRST, SECOND)
    const { key, rawTitle } = opened!
    const input = { key, rawTitle, note: "Tablette" }
    const saved = await workspaceActions.saveSubject(input)
    expect(notes()).toEqual(["Tablette", "Tablette"])
    expect(listed()).toEqual([
      [FIRST_KEY, "Tablette"],
      [SECOND_KEY, "Tablette"],
    ])
    await saved?.undo()
    expect(notes()).toEqual([undefined, undefined])

    await workspaceActions.saveSubject(input)
    await visit()
    full = null
    await refresh(FIRST, SECOND)
    expect(notes()).toEqual(["Tablette", "Tablette"])
  })

  const save = (fields: Partial<SaveSubjectInput>) => () =>
    workspaceActions.saveSubject({ rawTitle: CUT, ...fields })
  const isHidden = () =>
    collectHiddenNames(state().hiddenSubjects, subjects()).map(({ key }) => key)
  it.each([
    ["colour", save({ customColor: "#2E7D32" }), { color: "#2E7D32" }],
    ["name", save({ customTitle: "Réseaux" }), { title: "Réseaux" }],
    ["exam mark", save({ examRule: "forced" }), { type: "exam" }],
  ])("the first %s of a subject, and its undo", async (_, edit, shown) => {
    await show()
    full = "timetables"
    await refresh(FIRST)
    const before = events()
    const saved = await edit()
    expect(events()).toMatchObject([shown])
    await saved?.undo()
    expect(events()).toEqual(before)
  })

  it("the exam mark and the hiding of a class still shown cut", async () => {
    await show()
    const [seen] = events()
    full = "timetables"
    await refresh(FIRST)
    const marked = await workspaceActions.setEventExamStatus(
      seen!,
      true,
      "subject",
    )
    expect(events()).toMatchObject([{ type: "exam" }])
    await marked?.undo()
    expect(events()).toMatchObject([{ type: "cm" }])
    const hidden = await workspaceActions.hideClass(seen!, "subject")
    expect(isHidden()).toEqual([FIRST_KEY])
    await hidden?.undo()
    expect(isHidden()).toEqual([])
  })

  it("the edits made before, from the next one that is saved", async () => {
    await show({
      subjects: { [CUT_KEY]: RULE },
      examOverrides: { ...NONE, forcedSubjects: [CUT_KEY] },
    })
    full = "all"
    await refresh(FIRST, SECOND)
    full = "timetables"
    // The color of one subject: the note and the exam mark come with it.
    const input = { rawTitle: FIRST, customColor: "#B71C1C" }
    const saved = await workspaceActions.saveSubject(input)
    const kept = { subjectNote: "PC", type: "exam" }
    expect(events()).toMatchObject([
      { ...kept, color: "#B71C1C" },
      { ...kept, color: "#2E7D32" },
    ])
    await saved?.undo()
    expect(notes()).toEqual(["PC", "PC"])
  })

  it("what comes back after a reset that is taken back", async () => {
    await show({ subjects: { [CUT_KEY]: RULE } })
    const [opened] = subjects()
    const reset = await workspaceActions.resetSubject(opened!.key)
    full = "all"
    await refresh(FIRST)
    full = "timetables"
    await reset?.undo()
    expect(notes()).toEqual(["PC"])
  })

  it("nothing of a subject cleared since on its whole title", async () => {
    await show({ subjects: { [CUT_KEY]: RULE } })
    full = "timetables"
    await refresh(FIRST, SECOND)
    await workspaceActions.saveSubject({ rawTitle: FIRST, note: "" })
    await workspaceActions.renameCalendar(state().calendars[0]!.id, "M1")
    expect(notes()).toEqual([undefined, "PC"])
  })
})

it("keeps the exam mark of an id too long for an account", async () => {
  // 300 characters at most, and above 512 bytes.
  const uid = "é".repeat(260)
  await visit({ ...block, examOverrides: { ...NONE, forcedUids: [uid] } })
  await refresh(uid)
  expect(events()).toMatchObject([{ type: "exam" }])
  await mark(events()[0]!, false)
  expect(events()).toMatchObject([{ type: "cm" }])
})

describe("two texts that are cut in the middle of an emoji", () => {
  // Each one keeps its own first half of the emoji: they are two texts, and
  // reading a half as a replacement character makes them the same one.
  const texts = ["😀-L3", "🦉-L3"].map((end) => `${"x".repeat(298)}${end}`)
  const [one, two] = texts.map(asSavedBefore) as [string, string]
  /** One of each text, whatever the order on screen. */
  const shown = () =>
    texts.map((text) => events().find(({ uid }) => uid === text)!)
  const types = () => shown().map(({ type }) => type)
  const visitAndRefresh = async (saved?: object) => {
    await visit(saved)
    await refresh(...texts)
  }

  it("keep a mark each", async () => {
    await visitAndRefresh({
      ...block,
      subjects: {},
      examOverrides: { ...NONE, forcedUids: [one, two] },
    })
    expect(types()).toEqual(["exam", "exam"])
    for (const [i, others] of [
      [0, ["cm", "exam"]],
      [1, ["exam", "cm"]],
    ] as const) {
      const cleared = await mark(shown()[i]!, false)
      expect(types()).toEqual(others)
      await cleared?.undo()
      await visit()
      expect(types()).toEqual(["exam", "exam"])
      await mark(shown()[i]!, false)
      await visit()
      expect(types()).toEqual(others)
      await mark(shown()[i]!, true)
      await visit()
      expect(types()).toEqual(["exam", "exam"])
    }
    expect(state().classMarks).toMatchObject([{ uid: one }, { uid: two }])
  })

  it("keep their own edits as subjects", async () => {
    const keys = [one, two].map((title) => normalizeSubjectKey(title))
    await visitAndRefresh({
      ...block,
      subjects: {
        [keys[0]!]: { rawTitle: one, note: "First" },
        [keys[1]!]: { rawTitle: two, note: "Second" },
      },
      examOverrides: { ...NONE, forcedSubjects: [keys[1]] },
    })
    const notes = () => shown().map(({ subjectNote }) => subjectNote)
    expect(notes()).toEqual(["First", "Second"])
    expect(types()).toEqual(["cm", "exam"])
    await workspaceActions.saveSubject({ rawTitle: texts[0]!, note: "New" })
    await visit()
    expect(notes()).toEqual(["New", "Second"])
    expect(Object.keys(state().subjects)).toEqual([
      ...keys,
      ...texts.map((title) => normalizeSubjectKey(title)),
    ])
  })
})
