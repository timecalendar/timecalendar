import {
  getClassMarkKey,
  getIdOnlyMarkKey,
} from "@timecalendar/client-core/classes"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { matchMarks } from "../business/classMarks"
import { collectGoneClasses, hiddenTest } from "../business/hiddenClasses"
import { MAX_TITLE_LENGTH } from "../business/longTitles"
import { mergeVisibleEvents } from "../business/workspaceEvents"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
  readEvents,
} from "../testing/workspace"
import type { CalendarEventData, WorkspaceEvent } from "../types"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import type { TableWrites, WorkspaceBackend } from "./workspaceBackend"
import { classMarkOf, type ClassMarkRow } from "./workspaceRows"
import { writeWorkspace } from "./workspaceWriter"

const { hideClass, showClass, showSubject, setEventExamStatus } =
  workspaceActions
const state = () => useWorkspaceStore.getState()

const algo = makeEventData({ uid: "algo-1", title: "Algo TD" })
const algoLater = makeEventData({
  uid: "algo-2",
  title: "Algo TD",
  start: "2026-12-15T08:30:00.000Z",
  end: "2026-12-15T10:30:00.000Z",
})
const maths = makeEventData({ uid: "maths-1", title: "Maths" })
/** The school gives the class another time. */
const moved = {
  ...algo,
  start: "2026-12-14T13:30:00.000Z",
  end: "2026-12-14T15:30:00.000Z",
}

/** The school gives it another id, as some do at each export. */
const renumbered = { ...algo, uid: "algo-new" }
const changes = [
  ["another time", moved],
  ["another id", renumbered],
] as const

let backend: WorkspaceBackend
let refreshes = 0
/** Gives each calendar its timetable, as a refresh does. */
const refresh = async (feeds: Record<string, CalendarEventData[]>) => {
  refreshes += 1
  await workspaceActions.applySyncResults(
    Object.entries(feeds).map(([token, events]) =>
      makeSynced(token, token, events),
    ),
    new Date(Date.UTC(2026, 0, 1, 0, refreshes)).toISOString(),
  )
}
const rows = () => backend.transaction((tables) => tables.all("classMarks"))
const save = (...marks: ClassMarkRow[]) =>
  backend.transaction((tables) => {
    const writes: TableWrites = new Map([
      ["classMarks", new Map(marks.map((mark) => [mark.key, mark]))],
    ])
    return tables.save(writes)
  })
/** A tab of the version before: it knows a mark by the id of its class alone. */
const oldTab = {
  mark: async (uid: string, exam: ClassMarkRow["exam"] = "forced") => {
    const created = classMarkOf(uid)
    const row = (await rows()).find(({ key }) => key === created.key)
    await save({ ...(row ?? created), ...(exam === undefined ? {} : { exam }) })
  },
  /** The exams it shows. */
  forcedIds: async () =>
    (await rows())
      .filter(({ exam }) => exam === "forced")
      .map(({ uid }) => uid),
}
/** What any edit, refresh or visit does before its own work. */
const anyWrite = () => writeWorkspace(backend, () => Promise.resolve())

const shown = () => {
  const { calendars, eventCache, classMarks, hiddenSubjects } = state()
  const marks = matchMarks(classMarks, calendars, eventCache)
  const isHidden = hiddenTest(hiddenSubjects, marks)
  return mergeVisibleEvents(
    calendars,
    ({ token }) => eventCache[token]?.events ?? [],
  )
    .filter((event) => !isHidden(event))
    .map(({ uid }) => uid)
}
const gone = () => {
  const { calendars, eventCache, classMarks } = state()
  return collectGoneClasses(matchMarks(classMarks, calendars, eventCache)).map(
    ({ title }) => title,
  )
}
const eventOf = (uid: string): WorkspaceEvent => {
  const event = readEvents().find((candidate) => candidate.uid === uid)
  if (!event) throw new Error(`No class ${uid}`)
  return event
}
const isExam = (uid: string) => eventOf(uid).examResolution?.isExam
const keyOfClass = (event: CalendarEventData) => {
  const key = getClassMarkKey(event)
  if (!key) throw new Error("This class has no key")
  return key
}

beforeEach(async () => {
  vi.spyOn(console, "error").mockReturnValue()
  backend = await openTestWorkspace()
  await workspaceActions.addCalendar({ token: "a", name: "A" })
  await refresh({ a: [algo, algoLater, maths] })
})

describe("an exam mark known by its id receives the copy of its class", () => {
  it("once, without loss and under the same key", async () => {
    await oldTab.mark("algo-1")
    await anyWrite()
    const [mark, ...others] = await rows()
    expect(others).toEqual([])
    expect(mark).toMatchObject({
      key: getIdOnlyMarkKey("algo-1"),
      uid: "algo-1",
      exam: "forced",
      class: { uid: "algo-1", title: "Algo TD" },
    })
    expect(mark).not.toHaveProperty("hidden")

    await refresh({ a: [moved, algoLater, maths] })
    expect((await rows())[0]).toEqual(mark)
  })

  it.each(changes)("and then follows its class: %s", async (_, changed) => {
    await oldTab.mark("algo-1")
    await anyWrite()
    await refresh({ a: [changed, maths] })
    expect(isExam(changed.uid)).toBe(true)
    expect(isExam("maths-1")).toBe(false)
  })

  it("also when its id was cut", async () => {
    const uid = "x".repeat(400)
    await refresh({ a: [{ ...algo, uid }, maths] })
    await oldTab.mark(uid)
    expect((await rows())[0]?.uid).toHaveLength(300)
    await anyWrite()
    expect((await rows())[0]?.class?.uid).toBe(uid)
  })

  it("from a calendar that is switched off", async () => {
    await oldTab.mark("algo-1")
    await workspaceActions.toggleCalendar(state().calendars[0]!.id)
    expect((await rows())[0]?.class?.title).toBe("Algo TD")
  })

  it("not when two classes have this id, and it still applies to both", async () => {
    await refresh({ a: [algo, { ...algoLater, uid: "algo-1" }] })
    await oldTab.mark("algo-1")
    await anyWrite()
    const [mark] = await rows()
    expect(mark?.class).toBeUndefined()
    expect(
      readEvents().map(({ examResolution }) => examResolution?.isExam),
    ).toEqual([true, true])
  })

  it("not when no class has this id", async () => {
    await oldTab.mark("elsewhere")
    await anyWrite()
    expect(await rows()).toEqual([
      { ...classMarkOf("elsewhere"), exam: "forced" },
    ])
  })

  it("not before every saved calendar is loaded", async () => {
    await workspaceActions.addCalendar({ token: "b", name: "B" })
    await oldTab.mark("algo-1")
    await anyWrite()
    expect((await rows())[0]?.class).toBeUndefined()
    await refresh({ b: [] })
    await anyWrite()
    expect((await rows())[0]?.class).toBeDefined()
  })

  it.each([
    ["title", { title: `${"t".repeat(299)}…` }],
    ["long title", { title: `${"t".repeat(MAX_TITLE_LENGTH - 1)}…` }],
    ["long title of before", { title: `${"t".repeat(1999)}…` }],
  ])("not from a cut %s", async (_, texts) => {
    await refresh({ a: [{ ...algo, ...texts }] })
    await oldTab.mark("algo-1")
    await anyWrite()
    expect((await rows())[0]?.class).toBeUndefined()
    expect(isExam("algo-1")).toBe(true)
  })

  it("and undoing the edit of the same write keeps the copy", async () => {
    await oldTab.mark("algo-1")
    const saved = await setEventExamStatus(
      eventOf("algo-1"),
      false,
      "occurrence",
    )
    expect(isExam("algo-1")).toBe(false)
    await saved?.undo()
    expect(isExam("algo-1")).toBe(true)
    expect((await rows())[0]?.class).toBeDefined()
  })
})

describe("with a full storage, a mark known by its id", () => {
  const FULL = new DOMException("full", "QuotaExceededError")
  const science = { ...algoLater, uid: "algo-1", title: "Science" }

  /** The timetables do not fit any more, on this page or on the next ones. */
  const openFull = async () => {
    const refusing: WorkspaceBackend = {
      ...backend,
      close: () => {},
      transaction: (work) =>
        backend.transaction((tables) =>
          work({
            ...tables,
            save: (writes, context) => {
              const saved = [...(writes.get("timetables")?.values() ?? [])]
              if (isFull && saved.some((row) => row !== null)) throw FULL
              return tables.save(writes, context)
            },
          }),
        ),
    }
    await closeWorkspace()
    await openWorkspace(() => Promise.resolve(refusing))
  }
  let isFull = true

  beforeEach(async () => {
    isFull = true
    await backend.transaction((tables) =>
      tables.save(new Map([["timetables", new Map([["a", null]])]])),
    )
    await oldTab.mark("algo-1")
    await openFull()
  })

  it.each([
    ["on the same page", () => Promise.resolve()],
    ["on another page", openFull],
  ])(
    "stays on its class when another one takes its id %s",
    async (_, reopen) => {
      await refresh({ a: [algo, maths] })
      await reopen()
      isFull = false
      await refresh({ a: [renumbered, science, maths] })
      await anyWrite()
      expect((await rows())[0]?.class?.title).toBe("Algo TD")
      expect([isExam("algo-new"), isExam("algo-1")]).toEqual([true, false])
    },
  )

  it("also when nothing at all could be saved meanwhile", async () => {
    await closeWorkspace()
    let refuses = false
    const refusing: WorkspaceBackend = {
      ...backend,
      transaction: (work) =>
        refuses ? Promise.reject(FULL) : backend.transaction(work),
    }
    await openWorkspace(() => Promise.resolve(refusing))
    refuses = true
    await refresh({ a: [algo, maths] })
    refuses = false
    await refresh({ a: [renumbered, science, maths] })
    await anyWrite()
    expect((await rows())[0]?.class?.title).toBe("Algo TD")
  })
})

describe("a mark made on a class", () => {
  it("gets the key and the copy of the whole class", async () => {
    const uid = `${"u".repeat(400)}`
    const title = "T".repeat(450)
    const long = { ...algo, uid, title }
    await refresh({ a: [long] })
    await hideClass(eventOf(uid), "occurrence")
    expect(await rows()).toMatchObject([
      { key: keyOfClass(long), class: { uid, title }, hidden: true },
    ])
  })

  it("changes every mark that applies to the class", async () => {
    // An old mark by id, and one made here before the ids were matched.
    await oldTab.mark("algo-1")
    await anyWrite()
    const [byId] = await rows()
    await save({ ...byId!, key: keyOfClass(algo), exam: "forced" })
    await setEventExamStatus(eventOf("algo-1"), false, "occurrence")
    expect((await rows()).map(({ exam }) => exam)).toEqual([null, null])
    expect(isExam("algo-1")).toBe(false)
  })

  it("never hides through a mark that has no copy", async () => {
    await refresh({ a: [algo, { ...algoLater, uid: "algo-1" }] })
    await oldTab.mark("algo-1")
    await hideClass(
      readEvents().find(({ start }) => start === algo.start)!,
      "occurrence",
    )
    const marks = await rows()
    expect(marks.find(({ class: copy }) => !copy)).not.toHaveProperty("hidden")
    expect(shown()).toHaveLength(1)
  })

  it("refuses to hide a class alone when its texts are cut", async () => {
    await refresh({ a: [{ ...algo, title: `${"t".repeat(299)}…` }] })
    const saved = await hideClass(eventOf("algo-1"), "occurrence")
    expect(saved?.value).toBe(false)
    expect(await rows()).toEqual([])
    const all = await hideClass(eventOf("algo-1"), "subject")
    expect(all?.value).toBe(true)
    expect(shown()).toEqual([])
  })

  it("reaches the class that a refresh moved since the screen was drawn", async () => {
    const onScreen = eventOf("algo-1")
    await refresh({ a: [moved, maths] })
    await hideClass(onScreen, "occurrence")
    expect(shown()).toEqual(["maths-1"])
  })

  it("is saved when a full storage only holds the timetable in this tab", async () => {
    await backend.transaction((tables) =>
      tables.save(new Map([["timetables", new Map([["a", null]])]])),
    )
    await hideClass(eventOf("algo-1"), "occurrence")
    expect(shown()).toEqual(["maths-1", "algo-2"])
  })
})

describe("a hidden class", () => {
  it.each(changes)("stays hidden and an exam: %s", async (_, changed) => {
    await setEventExamStatus(eventOf("algo-1"), true, "occurrence")
    await hideClass(eventOf("algo-1"), "occurrence")
    await refresh({ a: [changed, maths] })
    expect(shown()).toEqual(["maths-1"])
    expect(isExam(changed.uid)).toBe(true)
  })

  it("does not hide another one when two could be the class", async () => {
    await hideClass(eventOf("algo-1"), "occurrence")
    const later = "2026-12-14T16:00:00.000Z"
    await refresh({ a: [moved, { ...moved, start: later }] })
    expect(shown()).toEqual(["algo-1", "algo-1"])
    expect(gone()).toEqual(["Algo TD"])
  })

  it("is hidden again when the school brings it back", async () => {
    await hideClass(eventOf("algo-1"), "occurrence")
    await refresh({ a: [maths] })
    expect(shown()).toEqual(["maths-1"])
    expect(gone()).toEqual(["Algo TD"])
    await refresh({ a: [algo, maths] })
    expect(shown()).toEqual(["maths-1"])
    expect(gone()).toEqual([])
  })

  it("that left the timetable can be shown again", async () => {
    await hideClass(eventOf("algo-1"), "occurrence")
    const [mark] = await rows()
    await refresh({ a: [maths] })
    await showClass(mark!.class!)
    expect(gone()).toEqual([])
    await refresh({ a: [algo] })
    expect(shown()).toEqual(["algo-1"])
  })

  it("is hidden in each of the calendars that have it", async () => {
    await workspaceActions.addCalendar({ token: "b", name: "B" })
    await refresh({ b: [algo] })
    await hideClass(eventOf("algo-1"), "occurrence")
    expect(await rows()).toHaveLength(1)
    await workspaceActions.toggleCalendar(state().calendars[0]!.id)
    expect(shown()).toEqual([])
  })
})

describe("classes hidden by their name", () => {
  it("go together, those to come included, and come back together", async () => {
    await hideClass(eventOf("algo-1"), "subject")
    expect(shown()).toEqual(["maths-1"])
    await refresh({ a: [algo, algoLater, { ...algo, uid: "new" }, maths] })
    expect(shown()).toEqual(["maths-1"])
    await showSubject(state().hiddenSubjects[0]!.key)
    expect(shown()).toHaveLength(4)
  })

  it("stay hidden when their colour is reset", async () => {
    await workspaceActions.saveSubject({ rawTitle: "Algo TD", note: "x" })
    await hideClass(eventOf("algo-1"), "subject")
    await workspaceActions.resetAllSubjects()
    expect(state().subjects).toEqual({})
    expect(shown()).toEqual(["maths-1"])
  })

  it("leave hidden the one that was also hidden alone", async () => {
    await hideClass(eventOf("algo-1"), "occurrence")
    await hideClass(eventOf("algo-2"), "subject")
    await showSubject(state().hiddenSubjects[0]!.key)
    expect(shown()).toEqual(["maths-1", "algo-2"])
  })
})

describe("undo", () => {
  it("leaves no cleared value that masks an older mark on the class", async () => {
    const saved = await hideClass(eventOf("algo-1"), "occurrence")
    await saved?.undo()
    const [undone] = await rows()
    expect(undone).not.toHaveProperty("hidden")
    // An older mark, under another key, that arrives later.
    await save({
      ...undone!,
      key: `${undone!.key}-older`,
      class: { ...undone!.class!, location: "elsewhere" },
      hidden: true,
    })
    expect(shown()).toEqual(["maths-1", "algo-2"])
  })

  it("of the exam mark brings the older mark back", async () => {
    await oldTab.mark("algo-1", "dismissed")
    await anyWrite()
    const before = await rows()
    const saved = await setEventExamStatus(
      eventOf("algo-1"),
      true,
      "occurrence",
    )
    expect(isExam("algo-1")).toBe(true)
    await saved?.undo()
    expect(await rows()).toEqual(before)
  })

  it.each(["occurrence", "subject"] as const)(
    "of hiding one %s keeps what another tab changed in between",
    async (scope) => {
      const saved = await hideClass(eventOf("algo-1"), scope)
      const isExamElsewhere = (row: object) => ({ ...row, exam: "forced" })
      await backend.transaction(async (tables) => {
        const table = scope === "subject" ? "subjects" : "classMarks"
        const all = await tables.all(table)
        await tables.save(
          new Map([
            [table, new Map(all.map((row) => [row.key, isExamElsewhere(row)]))],
          ]),
        )
      })
      await saved?.undo()
      expect(shown()).toHaveLength(3)
      expect(isExam("algo-1")).toBe(true)
    },
  )

  it("does not show a class that was hidden again since", async () => {
    const first = await hideClass(eventOf("algo-1"), "occurrence")
    await showClass(eventOf("algo-1"))
    await first?.undo()
    expect(shown()).toHaveLength(3)
    const shownAgain = await showClass(eventOf("algo-1"))
    await hideClass(eventOf("algo-1"), "occurrence")
    await shownAgain?.undo()
    expect(shown()).toEqual(["maths-1", "algo-2"])
  })
})

describe("a page of the version before", () => {
  it("shows the exam marks made here, and keeps their copy and what is hidden", async () => {
    await setEventExamStatus(eventOf("algo-1"), true, "occurrence")
    await hideClass(eventOf("algo-1"), "occurrence")
    const [before] = await rows()
    expect(await oldTab.forcedIds()).toEqual(["algo-1"])
    await oldTab.mark("maths-1")
    expect((await rows()).find(({ key }) => key === before!.key)).toEqual(
      before,
    )
  })

  it("keeps the copy of a mark that it changes", async () => {
    await oldTab.mark("algo-1")
    await anyWrite()
    const [filled] = await rows()
    await oldTab.mark("algo-1", null)
    expect(await rows()).toEqual([{ ...filled, exam: null }])
    expect(isExam("algo-1")).toBe(false)
  })

  it("adds a mark by id, which wins here once it has its copy", async () => {
    await setEventExamStatus(eventOf("algo-1"), true, "occurrence")
    // It cannot remove that mark: its own goes beside it.
    await oldTab.mark("algo-1", "dismissed")
    await anyWrite()
    const marks = await rows()
    expect(marks).toHaveLength(2)
    expect(marks.map(({ exam }) => exam)).toEqual(["dismissed", "dismissed"])
    expect(isExam("algo-1")).toBe(false)
  })
})
