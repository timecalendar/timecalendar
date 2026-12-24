import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { matchMarks } from "../business/classMarks"
import { hiddenTest } from "../business/hiddenClasses"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
  readEvents,
} from "../testing/workspace"
import {
  switchWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { applyRefresh, replaceCalendar } from "./missingCalendars"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import {
  addCalendar,
  CalendarChangedError,
  removeCalendar,
} from "./workspaceEdits"
import { keyOf, WORKSPACE_TABLES } from "./workspaceRows"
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

/** What a page opened later finds, which heard nothing. */
const reload = () => openTestWorkspace({ ...backend })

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
  const otherTab = (
    calendars: Parameters<typeof applyRefresh>[0]["calendars"],
    missing: string[],
    syncedAt: string,
  ) => writeWorkspace(backend, applyRefresh({ calendars, missing, syncedAt }))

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
    expect(classesOf("two")).toEqual(["two-old"])
  })

  it("keep the classes when an older answer without any comes back late", async () => {
    await addAll(["one"])
    await otherTab([], ["one"], at(5))
    await workspaceActions.applySyncResults([makeSynced("one", "Nom")], at(3))
    expect(calendarOf("one")).toMatchObject({
      name: "Nom one",
      missingAt: at(5),
      lastSyncedAt: at(0),
    })
    expect(classesOf("one")).toEqual(["one-old"])
    await reload()
    expect(classesOf("one")).toEqual(["one-old"])
  })

  it("keep them on the screen too when that late answer cannot be saved", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    await addAll(["one"])
    await otherTab([], ["one"], at(5))
    const { transaction } = backend
    backend.transaction = () => Promise.reject(new Error("no"))
    await workspaceActions.applySyncResults([makeSynced("one", "Nom")], at(3))
    backend.transaction = transaction
    expect(classesOf("one")).toEqual(["one-old"])
    expect(calendarOf("one")?.missingAt).toBe(at(5))
  })
})

describe("another workspace opened during a refresh", () => {
  it.each(["fails", "is saved"])(
    "learns nothing from it when it %s late",
    async (end) => {
      vi.spyOn(console, "error").mockReturnValue()
      await addAll(["one", "two"])
      const { transaction } = backend
      const late = Promise.withResolvers<void>()
      backend.transaction = async (work) => {
        await late.promise
        if (end === "fails") throw new Error("no")
        return transaction(work)
      }
      const refreshed = workspaceActions.applySyncResults(
        [answerOf("two", "two-new")],
        at(5),
        ["one"],
      )
      const next = createMemoryBackend()
      for (const token of ["one", "two"])
        await writeWorkspace(
          next,
          addCalendar(
            { token, name: "Nom" },
            { result: answerOf(token, `${token}-next`), syncedAt: at(1) },
          ),
        )
      await switchWorkspace(() => Promise.resolve(next))
      const { calendars, eventCache } = state()
      late.resolve()
      await refreshed

      expect(state().calendars).toEqual(calendars)
      expect(state().eventCache).toEqual(eventCache)
      const id = calendarOf("two")!.id
      await workspaceActions.toggleCalendar(id)
      expect(calendarOf("one")).not.toHaveProperty("missingAt")
    },
  )
})

describe("adding a missing calendar again", () => {
  const addAgain = async (synced = true) => {
    const { id } = calendarOf("two")!
    const saved = await workspaceActions.replaceCalendar(
      { id, token: "two" },
      { token: "two-again", name: "Autre", schoolName: "Université X" },
      synced
        ? { result: answerOf("two-again", "again"), syncedAt: at(6) }
        : undefined,
    )
    return { id, undo: () => saved!.undo!() }
  }

  beforeEach(async () => {
    await addAll(["one", "two", "three"])
    await workspaceActions.applySyncResults([], at(5), ["two"])
  })

  it("keeps its place, id and colour, and takes the new classes", async () => {
    const before = calendarOf("two")!
    await workspaceActions.toggleCalendar(before.id)
    const { id } = await addAgain()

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
    const saved = await workspaceActions.replaceCalendar(
      { id, token: "two" },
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
    expect(saved?.undo).toBeTypeOf("function")
  })

  it("comes back exactly after an undo, even when the new one refreshed", async () => {
    const start = "2026-12-14T08:30:00.000Z"
    const end = "2026-12-14T10:30:00.000Z"
    const classes = ["td", "cm", "tp"].map((uid) =>
      makeEventData({ uid, title: uid.toUpperCase(), start, end }),
    )
    await workspaceActions.applySyncResults(
      [makeSynced("two", "Nom two", classes)],
      at(6),
    )
    const classOf = (uid: string) =>
      readEvents().find((event) => event.uid === uid)!
    await workspaceActions.hideClass(classOf("td"), "occurrence")
    await workspaceActions.setEventExamStatus(classOf("cm"), true, "occurrence")
    await workspaceActions.toggleCalendar(calendarOf("two")!.id)
    await workspaceActions.applySyncResults([], at(7), ["two"])
    const { calendars, eventCache, classMarks } = state()

    // A wrong link: none of its classes is known.
    const saved = await workspaceActions.replaceCalendar(
      { id: calendarOf("two")!.id, token: "two" },
      { token: "wrong", name: "Nom two", schoolId: "x", schoolName: "X" },
      { result: answerOf("wrong", "other"), syncedAt: at(8) },
    )
    await workspaceActions.applySyncResults(
      [answerOf("wrong", "other-later")],
      at(9),
    )
    expect(classesOf("wrong")).toEqual(["other-later"])
    await saved!.undo!()

    const isBack = () => {
      expect(state().calendars).toEqual(calendars)
      expect(state().eventCache).toEqual(eventCache)
      expect(state().classMarks).toEqual(classMarks)
    }
    isBack()
    // The answer for the wrong calendar can still come back.
    await workspaceActions.applySyncResults([answerOf("wrong", "x")], at(10))
    isBack()
    await reload()
    isBack()
  })

  it("keeps what the student changed before the undo", async () => {
    const { id, undo } = await addAgain()
    await workspaceActions.recolorCalendar(id, "#10B981")
    await workspaceActions.toggleCalendar(id)
    await undo()
    expect(calendarOf("two")).toMatchObject({
      color: "#10B981",
      visible: false,
      missingAt: at(5),
    })
  })

  it("does not undo over a calendar that another tab changed again", async () => {
    const { id, undo } = await addAgain()
    await workspaceActions.applySyncResults([], at(8), ["two-again"])
    await writeWorkspace(
      backend,
      replaceCalendar(
        { id, token: "two-again" },
        { token: "two-third", name: "Nom two" },
      ),
    )
    const before = state()
    await undo()
    expect(state().calendars).toEqual(before.calendars)
    expect(state().eventCache).toEqual(before.eventCache)
  })

  it("adds it when another tab removed the old one meanwhile", async () => {
    const { id } = calendarOf("two")!
    await writeWorkspace(backend, removeCalendar(id))
    const saved = await workspaceActions.replaceCalendar(
      { id, token: "two" },
      { token: "two-again", name: "Nom two" },
      { result: answerOf("two-again", "again"), syncedAt: at(6) },
    )
    // It replaced nothing.
    expect(saved?.undo).toBeNull()
    expect(state().calendars.map(({ token }) => token)).toEqual([
      "one",
      "three",
      "two-again",
    ])
    expect(classesOf("two-again")).toEqual(["again"])
  })

  it("replaces nothing when another tab added it again first", async () => {
    const { id } = calendarOf("two")!
    await writeWorkspace(
      backend,
      replaceCalendar(
        { id, token: "two" },
        { token: "two-other", name: "Nom two" },
        { result: answerOf("two-other", "other"), syncedAt: at(6) },
      ),
    )
    const before = state()
    const refused = await workspaceActions
      .replaceCalendar(
        { id, token: "two" },
        { token: "two-again", name: "Nom two" },
        { result: answerOf("two-again", "again"), syncedAt: at(7) },
      )
      .catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(CalendarChangedError)
    expect(refused).toMatchObject({ isAvailable: true })
    expect(state().calendars).toEqual(before.calendars)
    expect(state().eventCache).toEqual(before.eventCache)
    expect(state().failure).toBeNull()
  })

  it("replaces nothing when the one that took its place is missing too", async () => {
    const { id } = await addAgain()
    await workspaceActions.applySyncResults([], at(8), ["two-again"])
    const before = state()
    const refused = await workspaceActions
      .replaceCalendar(
        { id, token: "two" },
        { token: "two-late", name: "Nom two" },
        { result: answerOf("two-late", "late"), syncedAt: at(9) },
      )
      .catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(CalendarChangedError)
    expect(refused).toMatchObject({ isAvailable: false })
    expect(state().calendars).toEqual(before.calendars)
    expect(classesOf("two-again")).toEqual(["again"])
  })

  it("replaces nothing when the server found it again", async () => {
    await workspaceActions.applySyncResults([answerOf("two", "back")], at(6))
    const before = state()
    await expect(addAgain()).rejects.toThrow(CalendarChangedError)
    expect(state().calendars).toEqual(before.calendars)
    expect(state().eventCache).toEqual(before.eventCache)
  })

  it("is not removed by a confirmation that was about the old one", async () => {
    const { id } = await addAgain()
    const before = state()
    await expect(workspaceActions.removeCalendar(id, "two")).rejects.toThrow(
      CalendarChangedError,
    )
    expect(state().calendars).toEqual(before.calendars)
    expect(classesOf("two-again")).toEqual(["again"])
    await workspaceActions.removeCalendar(id, "two-again")
    expect(calendarOf("two-again")).toBeUndefined()
  })
})

describe("a full storage", () => {
  /** A browser with room for `room.bytes`. */
  const withRoom = () => {
    const memory = createMemoryBackend()
    const room = { bytes: Infinity }
    let used = 0
    const backend: WorkspaceBackend = {
      ...memory,
      transaction: (work) =>
        memory.transaction((tables) =>
          work({
            ...tables,
            save: async (writes) => {
              let size = 0
              for (const table of WORKSPACE_TABLES) {
                const rows = new Map<string, object | null>(
                  (await tables.all(table)).map((row) => [
                    keyOf(table, row),
                    row,
                  ]),
                )
                for (const [key, row] of writes.get(table) ?? [])
                  rows.set(key, row)
                for (const row of rows.values())
                  if (row) size += JSON.stringify(row).length
              }
              if (size > room.bytes)
                throw new DOMException("full", "QuotaExceededError")
              used = size
              await tables.save(writes)
            },
          }),
        ),
    }
    return { backend, room, used: () => used }
  }
  const savedTimetables = async () =>
    (await backend.transaction((tables) => tables.all("timetables")))
      .map(({ token }) => token)
      .sort()
  const note = (length: number) =>
    workspaceActions.saveSubject({
      rawTitle: "Réseaux",
      note: "n".repeat(length),
    })

  let room: ReturnType<typeof withRoom>["room"]
  let used: ReturnType<typeof withRoom>["used"]
  beforeEach(async () => {
    vi.spyOn(console, "error").mockReturnValue()
    const storage = withRoom()
    ;({ backend, room, used } = storage)
    await openTestWorkspace(backend)
    await addAll(["one", "two"])
  })

  it("makes room with what the server can send again only", async () => {
    await workspaceActions.applySyncResults([], at(5), ["two"])
    room.bytes = used()
    expect(await note(20)).not.toBeNull()
    expect(await savedTimetables()).toEqual(["two"])
    expect(classesOf("one")).toEqual(["one-old"])
  })

  it("refuses an edit rather than lose the classes of a missing calendar", async () => {
    await workspaceActions.applySyncResults([], at(5), ["two"])
    room.bytes = used()
    expect(await note(4000)).toBeNull()
    expect(state().failure).toEqual({ reason: "full" })
    expect(state().subjects).toEqual({})
    expect(await savedTimetables()).toEqual(["one", "two"])
  })

  /** Another page of this browser, with a store of its own. */
  const openOtherPage = async () => {
    vi.resetModules()
    const page = await import("./calendarStore")
    await page.openWorkspace(() => Promise.resolve(backend))
    onTestFinished(() => page.closeWorkspace())
    return {
      note: (length: number) =>
        page.workspaceActions.saveSubject({
          rawTitle: "Anglais",
          note: "n".repeat(length),
        }),
    }
  }

  it("keeps the classes when nothing makes room, and an older answer comes back late", async () => {
    await workspaceActions.applySyncResults([], at(5), ["one"])
    room.bytes = used()
    await writeWorkspace(backend, removeCalendar(calendarOf("one")!.id))
    room.bytes = used()
    // Only the classes of the missing calendar are left.
    await workspaceActions.applySyncResults([], at(6), ["two"])
    const rows = await backend.transaction((tables) => tables.all("calendars"))
    expect(rows[0]).not.toHaveProperty("missingAt")

    await workspaceActions.applySyncResults([makeSynced("two", "Nom")], at(3))
    expect(classesOf("two")).toEqual(["two-old"])
    expect(calendarOf("two")?.missingAt).toBe(at(6))
    room.bytes = Infinity
    await workspaceActions.applySyncResults([makeSynced("two", "Nom")], at(4))
    await reload()
    expect(classesOf("two")).toEqual(["two-old"])
    expect(calendarOf("two")?.missingAt).toBe(at(6))
  })

  it("still says that it is missing until the classes of a later answer are saved", async () => {
    await workspaceActions.applySyncResults([], at(4), ["two"])
    room.bytes = 0
    await workspaceActions.applySyncResults([answerOf("two", "new")], at(5))
    room.bytes = Infinity
    await note(20)
    await workspaceActions.applySyncResults([makeSynced("two", "Nom")], at(3))
    await reload()
    expect(calendarOf("two")?.missingAt).toBe(at(4))
    expect(classesOf("two")).toEqual(["two-old"])
  })

  it("saves that one is missing when the rest of the refresh does not fit", async () => {
    await workspaceActions.removeCalendar(calendarOf("one")!.id)
    await workspaceActions.addCalendar({ token: "three", name: "Nom three" })
    const other = await openOtherPage()
    room.bytes = used() + 60
    await workspaceActions.applySyncResults([answerOf("three", "new")], at(5), [
      "two",
    ])
    expect(calendarOf("three")).not.toHaveProperty("lastSyncedAt")
    expect(classesOf("three")).toEqual(["new"])
    expect(await other.note(20)).toBeNull()
    expect(await savedTimetables()).toEqual(["two"])
  })

  it("keeps the classes from an edit made at the same time as the refresh", async () => {
    room.bytes = used()
    const edit = note(20)
    await workspaceActions.applySyncResults([], at(5), ["two"])
    expect(await edit).not.toBeNull()
    expect(await savedTimetables()).toEqual(["two"])
  })

  it("keeps the classes from an edit that makes room when the refresh arrives", async () => {
    room.bytes = used()
    const { transaction } = backend
    let isFull = false
    let refreshed: Promise<void> | undefined
    backend.transaction = (work) =>
      transaction((tables) =>
        work({
          all: async (table) => {
            const rows = await tables.all(table)
            if (isFull && table === "subjects" && !refreshed) {
              refreshed = workspaceActions.applySyncResults([], at(5), ["two"])
              await new Promise((resolve) => setTimeout(resolve))
            }
            return rows
          },
          save: (...writes) =>
            tables.save(...writes).catch((error: unknown) => {
              isFull = true
              throw error
            }),
        }),
      )
    expect(await note(20)).not.toBeNull()
    expect(refreshed).toBeDefined()
    await refreshed
    expect(await savedTimetables()).toEqual(["two"])
  })

  it("keeps the last classes of a calendar added again until its first refresh", async () => {
    await workspaceActions.applySyncResults([], at(5), ["two"])
    const saved = await workspaceActions.replaceCalendar(
      { id: calendarOf("two")!.id, token: "two" },
      { token: "two-again", name: "Nom two" },
    )
    room.bytes = used()
    expect(await note(20)).not.toBeNull()
    expect(await savedTimetables()).toEqual(["two-again"])
    room.bytes = Infinity
    await saved!.undo!()
    await reload()
    expect(calendarOf("two")).toMatchObject({
      missingAt: at(5),
      lastSyncedAt: at(0),
    })
    expect(classesOf("two")).toEqual(["two-old"])
  })

  it("can give up the classes of a calendar added again after its first refresh", async () => {
    await workspaceActions.applySyncResults([], at(5), ["two"])
    await workspaceActions.replaceCalendar(
      { id: calendarOf("two")!.id, token: "two" },
      { token: "two-again", name: "Nom two" },
    )
    await workspaceActions.applySyncResults([answerOf("two-again", "x")], at(6))
    room.bytes = used()
    expect(await note(20)).not.toBeNull()
    expect(await savedTimetables()).toEqual([])
  })

  describe("without room for a refresh that says that it is missing", () => {
    beforeEach(async () => {
      room.bytes = 0
      await workspaceActions.applySyncResults([answerOf("one", "new")], at(5), [
        "two",
      ])
    })

    it("says so on this page, with the classes", async () => {
      expect(calendarOf("two")?.missingAt).toBe(at(5))
      expect(calendarOf("one")).not.toHaveProperty("missingAt")
      expect(classesOf("one")).toEqual(["new"])
      expect(classesOf("two")).toEqual(["two-old"])
      expect(state().failure).toBeNull()
      expect(await savedTimetables()).toEqual(["one", "two"])
    })

    it("still says so after an edit, which makes no room with its classes", async () => {
      room.bytes = used()
      expect(await note(20)).not.toBeNull()
      expect(await savedTimetables()).toEqual(["two"])
      expect(calendarOf("two")?.missingAt).toBe(at(5))
      expect(await note(4000)).toBeNull()
      expect(await savedTimetables()).toEqual(["two"])
    })

    it("saves it with the next edit that has room, for the other pages", async () => {
      const other = await openOtherPage()
      room.bytes = used() + 200
      expect(await note(20)).not.toBeNull()
      room.bytes = used()
      expect(await other.note(20)).not.toBeNull()
      expect(await savedTimetables()).toEqual(["two"])
      await reload()
      expect(calendarOf("two")?.missingAt).toBe(at(5))
    })

    it("can be added again, and undone", async () => {
      room.bytes = Infinity
      const { id } = calendarOf("two")!
      const saved = await workspaceActions.replaceCalendar(
        { id, token: "two" },
        { token: "two-again", name: "Nom two" },
        { result: answerOf("two-again", "again"), syncedAt: at(6) },
      )
      expect(classesOf("two-again")).toEqual(["again"])
      await saved!.undo!()
      expect(calendarOf("two")?.missingAt).toBe(at(5))
      expect(classesOf("two")).toEqual(["two-old"])
    })

    it("stops saying so once the server finds it again", async () => {
      await workspaceActions.applySyncResults([answerOf("two", "back")], at(6))
      expect(calendarOf("two")).not.toHaveProperty("missingAt")
      expect(classesOf("two")).toEqual(["back"])
    })
  })
})
