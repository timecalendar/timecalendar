import { beforeEach, describe, expect, it } from "vitest"
import { matchMarks } from "../business/classMarks"
import { hiddenTest } from "../business/hiddenClasses"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
  readEvents,
} from "../testing/workspace"
import { useWorkspaceStore, workspaceActions } from "./calendarStore"
import { applyRefresh, replaceCalendar } from "./missingCalendars"
import type { WorkspaceBackend } from "./workspaceBackend"
import { removeCalendar } from "./workspaceEdits"
import { writeWorkspace } from "./workspaceWriter"

const at = (minute: number) =>
  `2026-12-11T10:${String(minute).padStart(2, "0")}:00.000Z`

const state = () => useWorkspaceStore.getState()
const calendarOf = (token: string) =>
  state().calendars.find((calendar) => calendar.token === token)
const classesOf = (token: string) =>
  state().eventCache[token]?.events.map(({ uid }) => uid)

const answerOf = (token: string, uid: string) =>
  makeSynced(token, `Nom ${token}`, [makeEventData({ uid })])

const TOKENS = ["one", "two", "three", "four", "five"]

/** Saves these calendars with one class each. */
const addAll = async (tokens: readonly string[]) => {
  for (const token of tokens)
    await workspaceActions.addCalendar(
      { token, name: `Nom ${token}` },
      { result: answerOf(token, `${token}-old`), syncedAt: at(0) },
    )
}

let backend: WorkspaceBackend
beforeEach(async () => {
  backend = await openTestWorkspace()
})

/** What a page opened later finds. */
const reload = () => openTestWorkspace(backend)

describe("a refresh with a missing calendar", () => {
  it("keeps the last classes of the only calendar, and says so", async () => {
    await addAll(["one"])
    const before = calendarOf("one")
    await workspaceActions.applySyncResults([], at(5), ["one"])

    expect(state().calendars).toEqual([{ ...before, missingAt: at(5) }])
    expect(classesOf("one")).toEqual(["one-old"])
    expect(state().eventCache["one"]?.syncedAt).toBe(at(0))
  })

  it("refreshes the four others when one of five is missing", async () => {
    await addAll(TOKENS)
    const others = TOKENS.filter((token) => token !== "three")
    await workspaceActions.applySyncResults(
      others.map((token) => answerOf(token, `${token}-new`)),
      at(5),
      ["three"],
    )

    expect(state().calendars.map(({ token }) => token)).toEqual(TOKENS)
    for (const token of others) {
      expect(classesOf(token)).toEqual([`${token}-new`])
      expect(calendarOf(token)).not.toHaveProperty("missingAt")
      expect(calendarOf(token)?.lastSyncedAt).toBe(at(5))
    }
    expect(classesOf("three")).toEqual(["three-old"])
    expect(calendarOf("three")).toMatchObject({
      missingAt: at(5),
      lastSyncedAt: at(0),
    })
  })

  it("still says so after a reload, with the last classes", async () => {
    await addAll(["one"])
    await workspaceActions.applySyncResults([], at(5), ["one"])
    await reload()
    expect(calendarOf("one")?.missingAt).toBe(at(5))
    expect(classesOf("one")).toEqual(["one-old"])
  })

  it("stops saying so once the server finds it again", async () => {
    await addAll(["one"])
    await workspaceActions.applySyncResults([], at(5), ["one"])
    await workspaceActions.applySyncResults([answerOf("one", "new")], at(6))
    expect(calendarOf("one")).not.toHaveProperty("missingAt")
    expect(classesOf("one")).toEqual(["new"])
    await reload()
    expect(calendarOf("one")).not.toHaveProperty("missingAt")
  })

  it("changes nothing for a calendar that the answer says nothing of", async () => {
    await addAll(["one", "two"])
    const before = state()
    await workspaceActions.applySyncResults([], at(5))
    expect(state().calendars).toEqual(before.calendars)
    expect(state().eventCache).toEqual(before.eventCache)
  })
})

describe("two tabs", () => {
  const otherTab = (...args: Parameters<typeof applyRefresh>) =>
    writeWorkspace(backend, applyRefresh(...args))

  it("both say that a calendar is missing, then that it is back", async () => {
    await addAll(["one"])
    await otherTab([], ["one"], at(5))
    expect(calendarOf("one")?.missingAt).toBe(at(5))
    await otherTab([answerOf("one", "new")], [], at(6))
    expect(calendarOf("one")).not.toHaveProperty("missingAt")
    expect(classesOf("one")).toEqual(["new"])
  })

  it("believe the latest answer, whichever is saved last", async () => {
    await addAll(["one", "two"])
    await otherTab([answerOf("one", "new")], ["two"], at(6))
    await workspaceActions.applySyncResults([answerOf("two", "late")], at(5), [
      "one",
    ])
    expect(calendarOf("one")).not.toHaveProperty("missingAt")
    expect(classesOf("one")).toEqual(["new"])
    expect(calendarOf("two")?.missingAt).toBe(at(6))
  })
})

describe("adding a missing calendar again", () => {
  const addAgain = async (synced = true) => {
    const { id } = state().calendars[1]!
    await workspaceActions.replaceCalendar(
      id,
      { token: "two-again", name: "Autre", schoolName: "Université X" },
      synced
        ? { result: answerOf("two-again", "again"), syncedAt: at(6) }
        : undefined,
    )
    return id
  }

  beforeEach(async () => {
    await addAll(["one", "two", "three"])
    await workspaceActions.applySyncResults([], at(5), ["two"])
  })

  it("keeps its place, id and colour, and takes the new classes", async () => {
    const before = calendarOf("two")!
    await workspaceActions.toggleCalendar(before.id)
    const id = await addAgain()

    expect(state().calendars.map(({ token }) => token)).toEqual([
      "one",
      "two-again",
      "three",
    ])
    expect(calendarOf("two-again")).toEqual({
      id,
      token: "two-again",
      name: "Nom two-again",
      color: before.color,
      visible: true,
      schoolName: "Université X",
      lastSyncedAt: at(6),
    })
    expect(classesOf("two-again")).toEqual(["again"])
    expect(state().eventCache).not.toHaveProperty("two")
  })

  it("shows the last classes until the first new ones", async () => {
    await addAgain(false)
    expect(calendarOf("two-again")).toMatchObject({ name: "Nom two" })
    expect(classesOf("two-again")).toEqual(["two-old"])
    await workspaceActions.applySyncResults(
      [answerOf("two-again", "again")],
      at(7),
    )
    expect(classesOf("two-again")).toEqual(["again"])
  })

  it("keeps the subjects", async () => {
    await workspaceActions.saveSubject({
      rawTitle: "Réseaux",
      note: "Salle au fond",
    })
    const { subjects } = state()
    await addAgain()
    expect(state().subjects).toEqual(subjects)
  })

  it("keeps hidden classes and exams, even when the school gives them other ids", async () => {
    const start = "2026-12-14T08:30:00.000Z"
    const end = "2026-12-14T10:30:00.000Z"
    const hidden = makeEventData({ uid: "td", title: "TD", start, end })
    const shown = makeEventData({ uid: "cm", title: "CM", start, end })
    const timetable = (token: string, ids: string) =>
      makeSynced(token, "Nom two", [
        { ...hidden, uid: `td-${ids}` },
        { ...shown, uid: `cm-${ids}` },
      ])
    const { id } = calendarOf("two")!
    await workspaceActions.applySyncResults([timetable("two", "old")], at(6))
    const classOf = (uid: string) =>
      readEvents().find((event) => event.uid === uid)!
    await workspaceActions.hideClass(classOf("td-old"), "occurrence")
    await workspaceActions.setEventExamStatus(
      classOf("cm-old"),
      true,
      "occurrence",
    )
    await workspaceActions.applySyncResults([], at(7), ["two"])
    await workspaceActions.replaceCalendar(
      id,
      { token: "two-again", name: "Nom two" },
      { result: timetable("two-again", "new"), syncedAt: at(8) },
    )

    const { calendars, eventCache, classMarks, hiddenSubjects } = state()
    const isHidden = hiddenTest(
      hiddenSubjects,
      matchMarks(classMarks, calendars, eventCache),
    )
    const added = readEvents().filter(({ calendarId }) => calendarId === id)
    expect(added.map(({ uid }) => uid).sort()).toEqual(["cm-new", "td-new"])
    expect(isHidden(classOf("td-new"))).toBe(true)
    expect(isHidden(classOf("cm-new"))).toBe(false)
    expect(classOf("cm-new").examResolution?.isExam).toBe(true)
    expect(classOf("td-new").examResolution?.isExam).toBe(false)
  })

  it("adds it when another tab removed the old one meanwhile", async () => {
    const { id } = calendarOf("two")!
    await writeWorkspace(backend, removeCalendar(id))
    await workspaceActions.replaceCalendar(
      id,
      { token: "two-again", name: "Nom two" },
      { result: answerOf("two-again", "again"), syncedAt: at(6) },
    )
    expect(state().calendars.map(({ token }) => token)).toEqual([
      "one",
      "three",
      "two-again",
    ])
    expect(classesOf("two-again")).toEqual(["again"])
  })

  it("is one calendar when two tabs add it again", async () => {
    const { id } = calendarOf("two")!
    await writeWorkspace(
      backend,
      replaceCalendar(id, { token: "two-other", name: "Nom two" }),
    )
    await addAgain()
    expect(state().calendars.map(({ token }) => token)).toEqual([
      "one",
      "two-again",
      "three",
    ])
  })
})

it("drops the classes of a missing calendar last when the storage is full", async () => {
  await addAll(["one", "two"])
  await workspaceActions.applySyncResults([], at(5), ["two"])
  const rows = async () =>
    (await backend.transaction((tables) => tables.all("timetables"))).map(
      ({ token }) => token,
    )
  await writeWorkspace(backend, () => Promise.resolve(), {
    withTimetables: false,
    keepMissing: true,
  })
  expect(await rows()).toEqual(["two"])
  await writeWorkspace(backend, () => Promise.resolve(), {
    withTimetables: false,
  })
  expect(await rows()).toEqual([])
})
