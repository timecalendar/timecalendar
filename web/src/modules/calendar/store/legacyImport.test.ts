import { beforeEach, describe, expect, it } from "vitest"
import { getIdOnlyMarkKey } from "@timecalendar/client-core/classes"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import {
  applyWorkspaceOverrides,
  mergeVisibleEvents,
} from "../business/workspaceEvents"
import { makeEventData, makeSynced } from "../testing/workspace"
import { syncCalendarsInput } from "../data/calendarSchemas"
import type { WorkspaceEvent, WorkspaceState } from "../types"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { LEGACY_STORAGE_KEY } from "./legacyWorkspace"
import { PREFERENCES_STORAGE_KEY } from "./preferences"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import { EMPTY_WORKSPACE } from "./workspaceDefaults"

/**
 * A workspace recorded with the last version that kept it in one block: the
 * block it wrote, and what that version showed when it was opened again.
 */
type Recorded = {
  raw: string
  shown: WorkspaceState
  events: WorkspaceEvent[]
}
const recorded = import.meta.glob<Recorded>("./fixtures/v1/*.json", {
  eager: true,
  import: "default",
})

let backend: WorkspaceBackend

const state = () => useWorkspaceStore.getState()
const shown = (): WorkspaceState => {
  const { calendars, preferences, eventCache, subjects, examOverrides } =
    state()
  return { calendars, preferences, eventCache, subjects, examOverrides }
}
const events = () =>
  applyWorkspaceOverrides(
    mergeVisibleEvents(
      state().calendars,
      ({ token }) => state().eventCache[token]?.events ?? [],
    ),
    state().subjects,
    state().examOverrides,
  )

/** Opens the page: the first time, or again. */
const open = async () => {
  await closeWorkspace()
  // The rows outlive the page.
  await openWorkspace(() => Promise.resolve({ ...backend, close: () => {} }))
  await settle()
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** An old tab saves its block. */
const oldTabSaves = async (block: unknown) => {
  localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(block))
  window.dispatchEvent(new StorageEvent("storage", { key: LEGACY_STORAGE_KEY }))
  await settle()
}

beforeEach(async () => {
  await closeWorkspace()
  localStorage.clear()
  backend = createMemoryBackend()
})

const calendar = {
  id: "id-1",
  token: "token-one",
  name: "L3",
  color: "#3B82F6",
  visible: true,
}
const algo = { rawTitle: "Algo", customTitle: "Algorithmique", emoji: "💻" }
const block = {
  calendars: [calendar],
  preferences: { view: "day", sidebarOpen: false },
  eventCache: {
    "token-one": {
      syncedAt: "2026-12-11T10:00:00.000Z",
      events: [makeEventData()],
    },
  },
  subjects: { algo },
  examOverrides: {
    forcedUids: ["ev-1"],
    dismissedUids: [],
    forcedSubjects: [],
    dismissedSubjects: [],
  },
}

describe("workspaces recorded with the previous version", () => {
  it("has ten of them", () => {
    expect(Object.keys(recorded)).toHaveLength(10)
  })

  it.each(Object.entries(recorded))(
    "%s is shown the same, twice, and is not written",
    async (_, { raw, shown: before, events: eventsBefore }) => {
      localStorage.setItem(LEGACY_STORAGE_KEY, raw)
      await open()
      expect(shown()).toEqual(before)
      expect(events()).toEqual(eventsBefore)
      await open()
      expect(shown()).toEqual(before)
      expect(events()).toEqual(eventsBefore)
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(raw)
    },
  )
})

describe("a damaged block", () => {
  it.each(["{oops", "[1,2,3]", '"text"', "null", ""])(
    "%j gives an empty workspace and stays as it is",
    async (raw) => {
      localStorage.setItem(LEGACY_STORAGE_KEY, raw)
      await open()
      expect(shown()).toEqual(EMPTY_WORKSPACE)
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(raw)
    },
  )

  it("removes nothing that was already imported", async () => {
    await oldTabSaves(block)
    await open()
    const before = shown()
    localStorage.setItem(LEGACY_STORAGE_KEY, '{"calendars":[{"id":"id-1","to')
    await open()
    expect(shown()).toEqual(before)
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    await open()
    expect(shown()).toEqual(before)
  })

  it("keeps its valid items", async () => {
    await oldTabSaves({
      calendars: [
        { ...calendar, color: "javascript:x", visible: false },
        { ...calendar, id: "2", name: "Same token" },
        { ...calendar, id: "3", token: "bad token!" },
        "garbage",
      ],
      preferences: { view: "month", sidebarOpen: false },
      eventCache: {
        "token-one": {
          syncedAt: "2026-12-11T10:00:00.000Z",
          events: [makeEventData(), { uid: "broken" }],
        },
        orphan: { syncedAt: "2026-12-11T10:00:00.000Z", events: [] },
      },
      subjects: { algo, " ": algo, broken: 3 },
      examOverrides: { forcedUids: ["ev-1", 3, ""] },
    })
    await open()
    expect(shown()).toEqual({
      calendars: [{ ...calendar, color: "#E91E63", visible: false }],
      preferences: { view: "workWeek", sidebarOpen: false },
      eventCache: {
        "token-one": {
          syncedAt: "2026-12-11T10:00:00.000Z",
          events: [makeEventData()],
        },
      },
      subjects: { algo },
      examOverrides: {
        ...EMPTY_WORKSPACE.examOverrides,
        forcedUids: ["ev-1"],
      },
    })
  })
})

describe("an old tab still open after the update", () => {
  beforeEach(async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(block))
    await open()
  })

  it("brings its later edits in, and only those", async () => {
    await workspaceActions.recolorCalendar("id-1", "#10B981")
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "PC" })
    // The old tab knows nothing of the two edits above.
    await oldTabSaves({
      ...block,
      calendars: [
        { ...calendar, name: "M1", visible: false },
        { ...calendar, id: "id-2", token: "token-two", name: "TD" },
      ],
      subjects: {
        algo: { rawTitle: "Algo", customTitle: "Algorithmes" },
        maths: { rawTitle: "Maths", customColor: "#2E7D32" },
      },
      examOverrides: { dismissedUids: ["ev-1"], forcedSubjects: ["algo"] },
    })
    expect(state().calendars).toEqual([
      { ...calendar, name: "M1", visible: false, color: "#10B981" },
      { ...calendar, id: "id-2", token: "token-two", name: "TD" },
    ])
    expect(state().subjects).toEqual({
      algo: { rawTitle: "Algo", customTitle: "Algorithmes", note: "PC" },
      maths: { rawTitle: "Maths", customColor: "#2E7D32" },
    })
    expect(state().examOverrides).toMatchObject({
      forcedUids: [],
      dismissedUids: ["ev-1"],
      forcedSubjects: ["algo"],
    })
  })

  it("stores a mark as the shared rules name it, and null once it is cleared", async () => {
    await oldTabSaves({
      ...block,
      examOverrides: {
        forcedUids: ["ev-1"],
        dismissedUids: ["ev-2"],
        forcedSubjects: ["algo"],
        dismissedSubjects: ["réseaux"],
      },
    })
    await workspaceActions.clearExamByUid("ev-1")
    const [marks, subjects] = await backend.transaction((tables) =>
      Promise.all([tables.all("classMarks"), tables.all("subjects")]),
    )
    expect(marks.map(({ key, uid }) => [key, uid])).toEqual(
      ["ev-1", "ev-2"].map((uid) => [getIdOnlyMarkKey(uid), uid]),
    )
    expect(Object.fromEntries(marks.map((m) => [m.uid, m.exam]))).toEqual({
      "ev-1": null,
      "ev-2": "dismissed",
    })
    expect(Object.fromEntries(subjects.map((s) => [s.key, s.exam]))).toEqual({
      algo: "forced",
      réseaux: "dismissed",
    })
  })

  it("does not undo a newer edit when it saves something else", async () => {
    await workspaceActions.renameCalendar("id-1", "Nouveau")
    await workspaceActions.saveSubject({
      rawTitle: "Algo",
      customTitle: "Neuf",
    })
    await workspaceActions.clearExamByUid("ev-1")
    await oldTabSaves({ ...block, preferences: { view: "agenda" } })
    expect(state().calendars[0]?.name).toBe("Nouveau")
    expect(state().subjects.algo?.customTitle).toBe("Neuf")
    expect(state().examOverrides.forcedUids).toEqual([])
    // How this version shows the timetable is its own.
    expect(state().preferences.view).toBe("day")
  })

  it("never deletes: something missing may be damage", async () => {
    await oldTabSaves({ calendars: [] })
    expect(state().calendars).toEqual([calendar])
    expect(state().subjects).toEqual({ algo })
    expect(state().examOverrides.forcedUids).toEqual(["ev-1"])
  })

  it("does not bring back a calendar removed here, unless it is added again", async () => {
    await workspaceActions.removeCalendar("id-1")
    await oldTabSaves({ ...block, calendars: [{ ...calendar, name: "M1" }] })
    await open()
    expect(state().calendars).toEqual([])
    await oldTabSaves({ ...block, calendars: [{ ...calendar, id: "id-9" }] })
    expect(state().calendars).toEqual([{ ...calendar, id: "id-9" }])
    expect(state().eventCache["token-one"]?.events).toHaveLength(1)
  })

  it("imports what it saved while no page was open", async () => {
    await closeWorkspace()
    await oldTabSaves({ ...block, calendars: [{ ...calendar, name: "M1" }] })
    await open()
    expect(state().calendars[0]?.name).toBe("M1")
  })

  it("brings a calendar in later when there was no room", async () => {
    for (let i = 0; i < 29; i += 1)
      await workspaceActions.addCalendar({ token: `token-x${i}`, name: "X" })
    const more = { ...calendar, id: "id-2", token: "token-two", name: "TD" }
    await oldTabSaves({ ...block, calendars: [calendar, more] })
    expect(state().calendars).toHaveLength(30)
    await workspaceActions.removeCalendar("id-1")
    expect(state().calendars.at(-1)).toEqual(more)
    await open()
    expect(state().calendars).toHaveLength(30)
  })

  it("brings it in when another tab made room", async () => {
    for (let i = 0; i < 29; i += 1)
      await workspaceActions.addCalendar({ token: `token-x${i}`, name: "X" })
    const more = { ...calendar, id: "id-2", token: "token-two", name: "TD" }
    await oldTabSaves({ ...block, calendars: [calendar, more] })
    await backend.transaction((tables) =>
      tables.save(new Map([["calendars", new Map([["id-1", null]])]])),
    )
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "PC" })
    await settle()
    expect(state().calendars.at(-1)).toEqual(more)
  })

  it("still refreshes when an undo then goes over the limit", async () => {
    for (let i = 0; i < 29; i += 1)
      await workspaceActions.addCalendar({ token: `token-x${i}`, name: "X" })
    const more = { ...calendar, id: "id-2", token: "token-two", name: "TD" }
    await oldTabSaves({ ...block, calendars: [calendar, more] })
    const removed = await workspaceActions.removeCalendar("id-1")
    await removed?.undo()
    await settle()
    const tokens = state().calendars.map(({ token }) => token)
    expect(tokens).toHaveLength(31)
    expect(syncCalendarsInput.safeParse({ tokens }).success).toBe(true)
  })
})

describe("a damaged item of the old block", () => {
  const marked = {
    ...block,
    subjects: {
      algo: {
        rawTitle: "Algo",
        customTitle: "Algorithmique",
        customColor: "#2E7D32",
        emoji: "💻",
        note: "Ancienne",
      },
    },
    examOverrides: { forcedSubjects: ["algo"], forcedUids: ["ev-1"] },
  }
  const edited = {
    rawTitle: "Algo",
    customTitle: "Algorithmique",
    customColor: "#2E7D32",
    emoji: "💻",
    note: "Nouvelle",
  }

  beforeEach(async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(marked))
    await open()
    await workspaceActions.saveSubject({ rawTitle: "Algo", note: "Nouvelle" })
    await workspaceActions.recolorCalendar("id-1", "#10B981")
  })

  it.each([
    ["no subject, with its exam still listed", {}],
    ["a note that is not a text", { ...marked.subjects.algo, note: 123 }],
    [
      "a note that is not a text and no colour",
      { rawTitle: "Algo", customTitle: "Algorithmique", note: 123 },
    ],
    ["a subject without its title", { emoji: "💻" }],
    ["a subject with nothing else than its title", { rawTitle: "Algo" }],
    ["a subject that is not one", "oops"],
  ])("changes nothing: %s", async (_, subject) => {
    await oldTabSaves({
      ...marked,
      subjects:
        typeof subject === "object" && Object.keys(subject).length === 0
          ? {}
          : { algo: subject },
    })
    expect(state().subjects).toEqual({ algo: edited })
    expect(state().examOverrides.forcedSubjects).toEqual(["algo"])
  })

  it.each([
    ["only its id and token", {}],
    ["bad values", { name: 3, color: "red", visible: "no" }],
    ["one bad value", { ...calendar, name: "L3", color: "red" }],
  ])("leaves a calendar as it is with %s", async (_, fields) => {
    await workspaceActions.toggleCalendar("id-1")
    await workspaceActions.renameCalendar("id-1", "Nouveau")
    await oldTabSaves({
      ...marked,
      calendars: [{ id: "id-1", token: "token-one", ...fields }],
    })
    expect(state().calendars).toEqual([
      { ...calendar, name: "Nouveau", visible: false, color: "#10B981" },
    ])
  })

  it("does not take a repaired value for an edit", async () => {
    await oldTabSaves({
      ...marked,
      calendars: [{ id: "id-1", token: "token-one" }],
      subjects: { algo: { ...marked.subjects.algo, note: null } },
    })
    await oldTabSaves(marked)
    expect(state().subjects).toEqual({ algo: edited })
    expect(state().calendars).toEqual([{ ...calendar, color: "#10B981" }])
  })

  it("still takes a field that the old version cleared", async () => {
    const { emoji: _, note: __, ...rest } = marked.subjects.algo
    await oldTabSaves({ ...marked, subjects: { algo: rest } })
    expect(state().subjects.algo).toEqual({
      rawTitle: "Algo",
      customTitle: "Algorithmique",
      customColor: "#2E7D32",
    })
  })
})

describe("a school that the old version no longer has", () => {
  it("is cleared, unless the calendar is damaged", async () => {
    const withSchool = { ...calendar, schoolId: "s1", schoolName: "Lyon" }
    await oldTabSaves({ ...block, calendars: [withSchool] })
    await open()
    await oldTabSaves({
      ...block,
      calendars: [{ id: "id-1", token: "token-one", name: "L3" }],
    })
    expect(state().calendars).toEqual([withSchool])
    await oldTabSaves(block)
    expect(state().calendars).toEqual([calendar])
  })
})

describe("two calendars that share an id", () => {
  const second = { ...calendar, token: "token-two", name: "TD" }

  it("are both kept, and followed apart", async () => {
    localStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ ...block, calendars: [calendar, second] }),
    )
    await open()
    expect(state().calendars.map((c) => c.name)).toEqual(["L3", "TD"])
    const [first, other] = state().calendars
    expect(first?.id).toBe("id-1")
    expect(other?.id).not.toBe("id-1")

    await oldTabSaves({
      ...block,
      calendars: [calendar, { ...second, name: "TD 2" }],
    })
    expect(state().calendars.map((c) => c.name)).toEqual(["L3", "TD 2"])
    expect(state().calendars[1]?.id).toBe(other?.id)

    // Its id is still the one of the block: this is not a new calendar.
    await workspaceActions.removeCalendar(other!.id)
    await open()
    expect(state().calendars.map((c) => c.name)).toEqual(["L3"])
  })
})

describe("a refresh made by the old version", () => {
  const cached = (syncedAt: string, uid: string, rest: object[] = []) => ({
    ...block,
    calendars: [{ ...calendar, lastSyncedAt: syncedAt }],
    eventCache: {
      "token-one": { syncedAt, events: [makeEventData({ uid }), ...rest] },
    },
  })
  const uids = () => state().eventCache["token-one"]?.events.map((e) => e.uid)

  beforeEach(async () => {
    await oldTabSaves(cached("2026-12-11T10:00:00.000Z", "first"))
    await open()
  })

  it("is taken when it is newer", async () => {
    await oldTabSaves(cached("2026-12-12T10:00:00.000Z", "newer"))
    await open()
    expect(uids()).toEqual(["newer"])
    expect(state().calendars[0]?.lastSyncedAt).toBe("2026-12-12T10:00:00.000Z")
  })

  it.each([
    ["older", cached("2026-12-10T10:00:00.000Z", "x")],
    ["from the future", cached("2999-12-12T10:00:00.000Z", "x")],
    ["damaged", cached("2026-12-12T10:00:00.000Z", "x", [{ uid: "broken" }])],
    [
      "made of cut titles",
      cached("2026-12-12T10:00:00.000Z", "x", [
        makeEventData({ title: `${"t".repeat(299)}…` }),
      ]),
    ],
  ])("is ignored when it is %s", async (_, old) => {
    await oldTabSaves(old)
    await open()
    expect(uids()).toEqual(["first"])
    expect(state().calendars[0]?.lastSyncedAt).toBe("2026-12-11T10:00:00.000Z")
  })
})

describe("exam marks saved while long ids were cut", () => {
  const start = "9".repeat(299)
  const cut = `${start}…`
  const [first, second] = [`${start}-a`, `${start}-b`]
  const old = { ...block, examOverrides: { forcedUids: [cut] } }
  const refresh = (uids: string[], minute = 0) =>
    workspaceActions.applySyncResults(
      [
        makeSynced(
          "token-one",
          "L3",
          uids.map((uid) => makeEventData({ uid })),
        ),
      ],
      `2026-12-12T10:0${minute}:00.000Z`,
    )
  const types = () => events().map((event) => event.type)

  it("follow the only class that matches", async () => {
    await oldTabSaves(old)
    await open()
    await refresh([first])
    expect(types()).toEqual(["exam"])
    // It is now a mark of this class only.
    await refresh([first, second], 1)
    expect(types()).toEqual(["exam", "cm"])
    // And it still receives what an old tab changes.
    await oldTabSaves({ ...old, examOverrides: { dismissedUids: [cut] } })
    expect(state().examOverrides).toMatchObject({
      forcedUids: [],
      dismissedUids: [first],
    })
  })

  it("apply to none, and are kept, when two classes match", async () => {
    await oldTabSaves(old)
    await open()
    await refresh([first, second])
    expect(types()).toEqual(["cm", "cm"])
    expect(state().examOverrides.forcedUids).toEqual([cut])
    await refresh([second], 1)
    expect(types()).toEqual(["exam"])
  })

  it("are found when they come from an old tab after the whole ids", async () => {
    await oldTabSaves({ ...block, examOverrides: {} })
    await open()
    await refresh([first])
    await oldTabSaves(old)
    expect(types()).toEqual(["exam"])
  })
})

describe("view preferences", () => {
  it("start from the block, then live on their own", async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(block))
    await open()
    expect(state().preferences).toEqual({ view: "day", sidebarOpen: false })
    workspaceActions.setPreferences({ view: "agenda" })
    await open()
    expect(state().preferences).toEqual({ view: "agenda", sidebarOpen: false })
    localStorage.setItem(PREFERENCES_STORAGE_KEY, "{oops")
    await open()
    expect(state().preferences).toEqual(EMPTY_WORKSPACE.preferences)
  })
})

describe("a subject saved under a cut title", () => {
  const start = "Groupe ".repeat(50)
  const [first, second] = [`${start}A`, `${start}B`]
  const cut = `${start.slice(0, 299)}…`
  const cutKey = normalizeSubjectKey(cut)
  const rule = { rawTitle: cut, customTitle: "Court", customColor: "#2E7D32" }
  const refresh = (titles: string[], minute = 0) =>
    workspaceActions.applySyncResults(
      [
        makeSynced(
          "token-one",
          "L3",
          titles.map((title, i) => makeEventData({ uid: `ev-${i}`, title })),
        ),
      ],
      `2026-12-12T10:0${minute}:00.000Z`,
    )
  const saved = {
    ...block,
    eventCache: {
      "token-one": {
        syncedAt: "2026-12-11T10:00:00.000Z",
        events: [makeEventData({ title: cut })],
      },
    },
    subjects: { [cutKey]: rule },
    examOverrides: { forcedSubjects: [cutKey] },
  }

  beforeEach(async () => {
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(saved))
    await open()
  })

  it("applies until the whole title is known, then follows it", async () => {
    expect(events()[0]).toMatchObject({ title: "Court", type: "exam" })
    await refresh([first])
    expect(events()[0]).toMatchObject({
      title: "Court",
      originalTitle: first,
      color: "#2E7D32",
      type: "exam",
    })
    expect(Object.keys(state().subjects)).toEqual([normalizeSubjectKey(first)])
  })

  it("still receives what an old tab changes", async () => {
    await refresh([first])
    await oldTabSaves({
      ...saved,
      subjects: { [cutKey]: { ...rule, customTitle: "Plus court" } },
    })
    expect(events()[0]).toMatchObject({ title: "Plus court" })
    expect(Object.keys(state().subjects)).toHaveLength(1)
  })

  it("does not bring back a field cleared since", async () => {
    await workspaceActions.saveSubject({ rawTitle: first, customTitle: "Neuf" })
    await workspaceActions.resetSubject(normalizeSubjectKey(first))
    await refresh([first])
    // The colour was never set under the whole title.
    expect(state().subjects).toEqual({
      [normalizeSubjectKey(first)]: { rawTitle: first, customColor: "#2E7D32" },
    })
  })

  it("follows at once when it comes after the whole title", async () => {
    await oldTabSaves({ ...saved, subjects: {}, examOverrides: {} })
    await workspaceActions.resetAllSubjects()
    await refresh([first])
    const note = { rawTitle: cut, note: "PC" }
    await oldTabSaves({ ...saved, subjects: { [cutKey]: note } })
    expect(events()[0]).toMatchObject({ subjectNote: "PC" })
  })

  it("applies to nothing, and is kept, when two titles match", async () => {
    await refresh([first, second])
    expect(events()).toMatchObject([
      { title: cut, isCustomized: false, type: "cm" },
      { title: cut, isCustomized: false, type: "cm" },
    ])
    expect(state().subjects).toEqual({ [cutKey]: rule })
    expect(state().examOverrides.forcedSubjects).toEqual([cutKey])
    // One of the two is over: the other one is then the only match.
    await refresh([second], 1)
    expect(events()[0]).toMatchObject({ title: "Court" })
  })
})
