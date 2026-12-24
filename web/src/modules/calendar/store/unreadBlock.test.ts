import { beforeEach, describe, expect, it } from "vitest"
import { makeEventData, makeSynced, readEvents } from "../testing/workspace"
import type { CalendarEventData } from "../types"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"

// What a student edits while the block of the version before cannot be read is
// newer than all that this block says, once it can be read again.

const { setEventExamStatus, saveSubject, applySyncResults } = workspaceActions
const state = () => useWorkspaceStore.getState()

const calendar = {
  id: "id-1",
  token: "token-one",
  name: "L3",
  color: "#3B82F6",
  visible: true,
}
const other = { ...calendar, id: "id-2", token: "token-two", name: "TD" }
const maths = makeEventData({ uid: "maths-1", title: "Maths" })
const later = {
  ...maths,
  start: "2026-12-15T08:30:00.000Z",
  end: "2026-12-15T10:30:00.000Z",
}
const NO_EXAMS = {
  forcedUids: [],
  dismissedUids: [],
  forcedSubjects: [],
  dismissedSubjects: [],
}
const blockWith = (parts: object = {}) =>
  JSON.stringify({
    calendars: [calendar],
    preferences: {},
    eventCache: {},
    subjects: {},
    examOverrides: NO_EXAMS,
    ...parts,
  })
const dismissed = { ...NO_EXAMS, dismissedUids: ["maths-1"] }
const forced = { ...NO_EXAMS, forcedUids: ["maths-1"] }

let backend: WorkspaceBackend

/** Opens the page again, with this text in the old block. */
const visit = async (raw: string) => {
  await closeWorkspace()
  localStorage.setItem(LEGACY_STORAGE_KEY, raw)
  await openWorkspace(() => Promise.resolve({ ...backend, close: () => {} }))
}
let refreshes = 0
const refresh = (token: string, events: CalendarEventData[]) => {
  refreshes += 1
  return applySyncResults(
    [makeSynced(token, "L3", events)],
    new Date(Date.UTC(2026, 0, 1, 0, refreshes)).toISOString(),
  )
}
const eventOf = (event: CalendarEventData) =>
  readEvents().find(
    ({ uid, start }) => uid === event.uid && start === event.start,
  )!
const mark = (event: CalendarEventData, isExam: boolean) =>
  setEventExamStatus(eventOf(event), isExam, "occurrence")
const isExam = (event: CalendarEventData) =>
  eventOf(event).examResolution?.isExam
const savedExams = async () =>
  (await backend.transaction((tables) => tables.all("classMarks"))).map(
    ({ exam }) => exam,
  )

beforeEach(async () => {
  localStorage.clear()
  backend = createMemoryBackend()
  await visit(blockWith())
  await refresh("token-one", [maths])
})

const UNREADABLE = "{oops"

describe("the exam mark of a class, made while the block could not be read", () => {
  it("wins over an older one of the block, in both records", async () => {
    await visit(UNREADABLE)
    await mark(maths, true)
    await visit(blockWith({ examOverrides: dismissed }))
    expect(isExam(maths)).toBe(true)
    expect(await savedExams()).toEqual(["forced", "forced"])
  })

  it("wins when the student cleared it", async () => {
    await visit(UNREADABLE)
    await mark(maths, true)
    await mark(maths, false)
    await visit(blockWith({ examOverrides: forced }))
    expect(isExam(maths)).toBe(false)
  })

  it("leaves the old one when the student took it back", async () => {
    await visit(UNREADABLE)
    const saved = await mark(maths, true)
    await saved?.undo()
    await visit(blockWith({ examOverrides: forced }))
    expect(isExam(maths)).toBe(true)
  })

  it("wins when the old one finds its class at a later visit only", async () => {
    await visit(blockWith({ calendars: [calendar, other] }))
    await visit(UNREADABLE)
    await mark(maths, true)
    const recovered = blockWith({
      calendars: [calendar, other],
      examOverrides: dismissed,
    })
    await visit(recovered)
    expect(isExam(maths)).toBe(true)
    await refresh("token-two", [])
    await visit(recovered)
    expect(isExam(maths)).toBe(true)
    expect(await savedExams()).toEqual(["forced", "forced"])
  })

  it("leaves the old one on the other classes with this id", async () => {
    const exam = { ...later, title: "Examen Maths" }
    await refresh("token-one", [maths, exam])
    await visit(UNREADABLE)
    await mark(maths, true)
    await visit(blockWith({ examOverrides: dismissed }))
    expect([isExam(maths), isExam(exam)]).toEqual([true, false])
  })

  it("does not win over what an old tab changes afterwards", async () => {
    await visit(blockWith({ calendars: [calendar, other] }))
    await visit(UNREADABLE)
    await mark(maths, true)
    const calendars = [calendar, other]
    await visit(blockWith({ calendars, examOverrides: dismissed }))
    await visit(blockWith({ calendars, examOverrides: forced }))
    await visit(blockWith({ calendars, examOverrides: dismissed }))
    await refresh("token-two", [])
    await visit(blockWith({ calendars, examOverrides: dismissed }))
    expect(isExam(maths)).toBe(false)
  })
})

describe("the other edits made while the block could not be read", () => {
  const old = {
    calendars: [{ ...calendar, name: "Vieux", color: "#2E7D32" }],
    subjects: {
      maths: {
        rawTitle: "Maths",
        customTitle: "Vieux",
        customColor: "#2E7D32",
      },
    },
    examOverrides: { ...NO_EXAMS, dismissedSubjects: ["maths"] },
  }
  /** Ways in which the block, or the part that holds these, is not readable. */
  it.each([
    ["the whole block", UNREADABLE],
    [
      "each of its parts",
      blockWith({ calendars: "oops", subjects: 3, examOverrides: null }),
    ],
    [
      "each item",
      blockWith({
        calendars: [{ ...calendar, name: 3, color: 3 }],
        subjects: { maths: "oops" },
        examOverrides: { ...NO_EXAMS, dismissedSubjects: [null] },
      }),
    ],
  ])("win on names, colours, exams and hidden classes: %s", async (_, raw) => {
    await visit(raw)
    await workspaceActions.renameCalendar("id-1", "Neuf")
    await workspaceActions.recolorCalendar("id-1", "#10B981")
    await saveSubject({
      rawTitle: "Maths",
      customTitle: "Neuf",
      customColor: "#10B981",
      examRule: "forced",
    })
    await workspaceActions.hideClass(eventOf(maths), "occurrence")
    await visit(blockWith(old))
    expect(state().calendars).toMatchObject([
      { name: "Neuf", color: "#10B981" },
    ])
    expect(state().subjects.maths).toMatchObject({
      customTitle: "Neuf",
      customColor: "#10B981",
    })
    expect(state().examOverrides.forcedSubjects).toEqual(["maths"])
    expect(state().classMarks).toMatchObject([{ hidden: true }])
  })

  it("win on a long title, whose old name is cut", async () => {
    const title = `Maths ${"g".repeat(400)}`
    const rawTitle = `${title.slice(0, 299)}…`
    await refresh("token-one", [{ ...maths, title }])
    await visit(UNREADABLE)
    await saveSubject({ rawTitle: title, customColor: "#10B981" })
    await workspaceActions.resetAllSubjects()
    await visit(
      blockWith({
        subjects: {
          [rawTitle.toLowerCase()]: {
            rawTitle,
            customColor: "#2E7D32",
            note: "Ancienne",
          },
        },
      }),
    )
    const saved = state().subjects[title.toLowerCase()]
    expect(saved).not.toHaveProperty("customColor")
    // What the student did not touch still comes.
    expect(saved).toMatchObject({ note: "Ancienne" })
  })
})
