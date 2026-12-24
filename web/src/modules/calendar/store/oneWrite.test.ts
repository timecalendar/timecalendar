import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { applyWorkspaceOverrides } from "../business/workspaceEvents"
import { parseCalendarEvent } from "../data/mappers/calendars"
import { makeEventData, makeSynced } from "../testing/workspace"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import { writeWorkspace } from "./workspaceWriter"

// An edit is always newer than all that the old block brought before it,
// whatever went wrong with the block or with the comparison in between.

const TOKEN = "token-one"
const calendar = { id: "c1", token: TOKEN, name: "L3" }
const blockWith = (note: string, rest: object = {}) =>
  JSON.stringify({
    calendars: [calendar],
    subjects: { algo: { rawTitle: "Algo", note, ...rest } },
  })
const leave = (raw: string) => localStorage.setItem(LEGACY_STORAGE_KEY, raw)
const state = () => useWorkspaceStore.getState()
const note = () => state().subjects.algo?.note
const saveNote = (text: string) =>
  workspaceActions.saveSubject({ rawTitle: "Algo", note: text })

let backend: WorkspaceBackend
/** Opens the page once more; the rows outlive it. */
const visit = async (from: WorkspaceBackend = backend) => {
  await closeWorkspace()
  await openWorkspace(() => Promise.resolve({ ...from, close: () => {} }))
}

/** The browser refuses to give the old block. */
const blockStorage = () => {
  const getItem = Reflect.get(Storage.prototype, "getItem")
  return vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
    this: Storage,
    key,
  ) {
    if (key === LEGACY_STORAGE_KEY)
      throw new DOMException("denied", "SecurityError")
    return getItem.call(this, key)
  })
}

beforeEach(async () => {
  await closeWorkspace()
  localStorage.clear()
  vi.spyOn(console, "error").mockReturnValue()
  backend = createMemoryBackend()
})
afterEach(() => vi.restoreAllMocks())

describe("an edit made while a comparison is still owed", () => {
  it("stays newer when the first comparison failed", async () => {
    leave(blockWith("first"))
    await visit()
    leave(blockWith("rollback"))
    let refused = 0
    await visit({
      ...backend,
      transaction: (work) =>
        (refused += 1) > 1
          ? backend.transaction(work)
          : Promise.reject(new Error("aborted")),
    })
    expect(state().importFailed).toBe(true)
    expect(await saveNote("newer")).not.toBeNull()
    expect(state().importFailed).toBe(false)
    expect(note()).toBe("newer")
    await visit()
    expect(note()).toBe("newer")
  })

  it("is saved with what the old block brings, or not at all", async () => {
    leave(blockWith("first"))
    await visit()
    leave(blockWith("rollback", { emoji: "💻" }))
    // The `storage` event did not come yet.
    const saved = await saveNote("newer")
    expect(state().subjects.algo).toMatchObject({ note: "newer", emoji: "💻" })
    await saved?.undo()
    expect(state().subjects.algo).toMatchObject({
      note: "rollback",
      emoji: "💻",
    })
  })
})

describe("the first screen", () => {
  it("has what another tab imported meanwhile", async () => {
    leave(JSON.stringify({ calendars: [] }))
    await visit()
    leave(blockWith("first"))
    const seen: number[] = []
    const stop = useWorkspaceStore.subscribe(({ status, calendars }) => {
      if (status === "ready") seen.push(calendars.length)
    })
    let isFirst = true
    await visit({
      ...backend,
      transaction: async (work) => {
        if (isFirst) {
          isFirst = false
          await new Promise((resolve) => setTimeout(resolve, 5))
          await writeWorkspace(backend, () => Promise.resolve())
        }
        return backend.transaction(work)
      },
    })
    stop()
    expect(seen.length).toBeGreaterThan(0)
    expect(seen).not.toContain(0)
  })
})

describe("a block that cannot be read", () => {
  it("is not an absent one: the page says that something is missing", async () => {
    leave(blockWith("old", { emoji: "💻" }))
    const blocked = blockStorage()
    await visit()
    expect(state()).toMatchObject({ status: "ready", importFailed: true })
    await workspaceActions.addCalendar({ token: TOKEN, name: "Mine" })
    await saveNote("mine")
    blocked.mockRestore()
    await visit()
    // Only what was never set here.
    expect(state().subjects.algo).toMatchObject({ note: "mine", emoji: "💻" })
    expect(state().calendars).toHaveLength(1)
    expect(state().calendars[0]?.name).toBe("Mine")
    expect(state().importFailed).toBe(false)
  })

  it.each(["{oops", "null", "[1]", ""])(
    "is not imported when it is %j",
    async (raw) => {
      leave(raw)
      await visit()
      await saveNote("mine")
      leave(blockWith("old", { emoji: "💻" }))
      await visit()
      expect(state().calendars).toHaveLength(1)
      expect(state().subjects.algo).toMatchObject({ note: "mine", emoji: "💻" })
    },
  )

  it("does not let its older values replace the edits made meanwhile", async () => {
    leave(blockWith("first"))
    await visit()
    await closeWorkspace()
    // The old version saved this before the edit below.
    leave(blockWith("rollback", { emoji: "💻" }))
    const blocked = blockStorage()
    await visit()
    expect(state().importFailed).toBe(false)
    await saveNote("newer")
    await workspaceActions.removeCalendar("c1")
    blocked.mockRestore()
    await visit()
    expect(state().subjects.algo).toMatchObject({ note: "newer", emoji: "💻" })
    expect(state().calendars).toEqual([])
    // What it saves from now on is newer again.
    leave(blockWith("last", { emoji: "💻" }))
    await visit()
    expect(note()).toBe("last")
  })

  it("does not replace them either when it comes back in pieces", async () => {
    const block = (note: unknown) =>
      JSON.stringify({
        calendars: [calendar],
        subjects: { algo: { rawTitle: "Algo", emoji: "📚", note } },
      })
    leave(block("first"))
    await visit()
    leave("{oops")
    await saveNote("here")
    // The same field is damaged, then readable again.
    for (const note of [17, "rollback"]) {
      leave(block(note))
      await visit()
      expect(state().subjects.algo?.note).toBe("here")
    }
    // Compared since: a later edit of the old version comes in.
    leave(block("later"))
    await visit()
    expect(state().subjects.algo?.note).toBe("later")
  })

  it("keeps the edit of a field that was damaged from the start", async () => {
    const block = (color: string) =>
      JSON.stringify({ calendars: [{ ...calendar, color }], subjects: {} })
    leave(block("red"))
    await visit()
    const { id } = state().calendars[0]!
    await workspaceActions.recolorCalendar(id, "#84CC16")
    leave(block("#F59E0B"))
    await visit()
    expect(state().calendars[0]?.color).toBe("#84CC16")
  })
})

describe("a full storage", () => {
  it("saves the edit and what the old block brings, without the timetables", async () => {
    const full: WorkspaceBackend = {
      ...backend,
      transaction: (work) =>
        backend.transaction(async (tables) => {
          const result = await work(tables)
          if ((await tables.all("timetables")).length > 0)
            throw new DOMException("full", "QuotaExceededError")
          return result
        }),
    }
    leave(JSON.stringify({ calendars: [] }))
    await visit(full)
    leave(
      JSON.stringify({
        ...(JSON.parse(blockWith("old")) as object),
        eventCache: {
          [TOKEN]: { syncedAt: "2026-12-11T10:00:00.000Z", events: [] },
        },
      }),
    )
    expect(
      await workspaceActions.saveSubject({ rawTitle: "Maths", note: "PC" }),
    ).not.toBeNull()
    expect(state().calendars).toHaveLength(1)
    expect(note()).toBe("old")
    expect(state().subjects.maths?.note).toBe("PC")
  })
})

describe("a date in the future", () => {
  const FUTURE = "2999-01-01T00:00:00.000Z"
  const titles = () => state().eventCache[TOKEN]?.events.map((e) => e.title)
  const refresh = (title: string) =>
    workspaceActions.applySyncResults(
      [makeSynced(TOKEN, "L3", [makeEventData({ title })])],
      new Date().toISOString(),
    )

  it.each([
    ["the calendar and its timetable", { lastSyncedAt: FUTURE }],
    ["the timetable only", {}],
  ])("never wins over a refresh made now: in %s", async (_, dates) => {
    leave(
      JSON.stringify({
        calendars: [{ ...calendar, ...dates }],
        eventCache: {
          [TOKEN]: {
            syncedAt: FUTURE,
            events: [makeEventData({ title: "Old" })],
          },
        },
      }),
    )
    await visit()
    // It is all there is until then.
    expect(titles()).toEqual(["Old"])
    await refresh("New")
    expect(titles()).toEqual(["New"])
    await visit()
    expect(titles()).toEqual(["New"])
  })

  describe("once the clock has passed it", () => {
    const at = (time: string) => `2026-12-12T${time}:00.000Z`
    const block = (syncedAt: string, title: string, note = "") =>
      JSON.stringify({
        calendars: [calendar],
        subjects: { algo: { rawTitle: "Algo", emoji: "📚", note } },
        eventCache: {
          [TOKEN]: { syncedAt, events: [makeEventData({ title })] },
        },
      })
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] })
      vi.setSystemTime(at("10:00"))
    })
    afterEach(() => vi.useRealTimers())

    it.each([
      ["from the first import", block(at("12:00"), "Old")],
      ["seen after it", block(at("08:00"), "Older")],
    ])("is still older than a refresh made here: %s", async (_, first) => {
      leave(first)
      await visit()
      await refresh("New")
      leave(block(at("12:00"), "Old"))
      await visit()
      expect(titles()).toEqual(["New"])
      vi.setSystemTime(at("13:00"))
      // The block changes, and not its timetable.
      leave(block(at("12:00"), "Old", "changed"))
      await visit()
      expect(note()).toBe("changed")
      expect(titles()).toEqual(["New"])
      // A refresh of the old version, this time.
      leave(block(at("12:30"), "Newest"))
      await visit()
      expect(titles()).toEqual(["Newest"])
    })
  })
})

describe("an edit under a cut title or id, once the whole one is known", () => {
  const start = "m".repeat(299)
  const [cut, whole] = [`${start}…`, `${start}abc`]
  const cutKey = normalizeSubjectKey(cut)
  const wholeKey = normalizeSubjectKey(whole)
  const refresh = () =>
    workspaceActions.applySyncResults(
      [makeSynced(TOKEN, "L3", [makeEventData({ uid: whole, title: whole })])],
      "2026-12-12T10:00:00.000Z",
    )
  const submit = (fields: object) =>
    workspaceActions.saveSubject({
      key: cutKey,
      rawTitle: cut,
      ...fields,
    })
  const open = async (subject: object | null) => {
    leave(
      JSON.stringify({
        calendars: [calendar],
        ...(subject ? { subjects: { [cutKey]: subject } } : {}),
        examOverrides: subject
          ? { forcedUids: [cut], forcedSubjects: [cutKey] }
          : {},
      }),
    )
    await visit()
    await refresh()
  }

  it("changes the subject that took its place", async () => {
    await open({ rawTitle: cut, note: "old" })
    await submit({ note: "new", examRule: "dismissed" })
    expect(state().subjects).toEqual({
      [wholeKey]: { rawTitle: whole, note: "new" },
    })
    expect(state().examOverrides).toMatchObject({
      forcedSubjects: [],
      dismissedSubjects: [wholeKey],
    })
    await workspaceActions.resetSubject(cutKey)
    expect(state().subjects).toEqual({})
  })

  it("is not lost when nothing had been saved under the cut title", async () => {
    await open(null)
    await submit({ note: "new" })
    expect(state().subjects).toEqual({
      [wholeKey]: { rawTitle: whole, note: "new" },
    })
  })

  it("changes the exam mark that took its place", async () => {
    await open({ rawTitle: cut, note: "old" })
    expect(state().examOverrides.forcedUids).toEqual([whole])
    await workspaceActions.setEventExamStatus(
      {
        uid: cut,
        title: "Other",
        examResolution: { autoDetected: true },
      },
      false,
      "occurrence",
    )
    expect(state().examOverrides).toMatchObject({
      forcedUids: [],
      dismissedUids: [whole],
    })
    await workspaceActions.clearExamByUid(cut)
    expect(state().examOverrides.dismissedUids).toEqual([])
  })
})

describe("an id too long for an account", () => {
  const typesOf = () =>
    applyWorkspaceOverrides(
      (state().eventCache[TOKEN]?.events ?? []).map((event) => ({
        ...event,
        key: event.uid,
        calendarId: "c1",
        calendarName: "L3",
        calendarColor: "#E91E63",
      })),
      state().subjects,
      state().examOverrides,
    ).map((event) => event.type)
  const refresh = (uids: string[]) =>
    workspaceActions.applySyncResults(
      [
        makeSynced(
          TOKEN,
          "L3",
          uids.map((uid) =>
            parseCalendarEvent({
              uid,
              title: "Réseaux",
              startsAt: "2026-12-14T08:30:00.000Z",
              endsAt: "2026-12-14T10:30:00.000Z",
              type: "cm",
            })!,
          ),
        ),
      ],
      new Date().toISOString(),
    )

  it("keeps the exam mark that it has", async () => {
    const uid = "é".repeat(260)
    leave(
      JSON.stringify({
        calendars: [calendar],
        examOverrides: { forcedUids: [uid] },
      }),
    )
    await visit()
    await refresh([uid])
    expect(typesOf()).toEqual(["exam"])
  })

  it("does not share its mark with another one", async () => {
    await workspaceActions.addCalendar({ token: TOKEN, name: "L3" })
    const uids = ["a", "b"].map((end) => `${"1".repeat(512)}${end}`)
    await refresh(uids)
    await workspaceActions.markExamByUid(uids[0]!)
    expect(typesOf()).toEqual(["exam", "cm"])
  })
})
