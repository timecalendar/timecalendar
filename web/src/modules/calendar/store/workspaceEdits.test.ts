import { beforeEach, describe, expect, it } from "vitest"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import { useWorkspaceStore, workspaceActions } from "./calendarStore"
import { CALENDAR_COLORS, MAX_CALENDARS } from "./workspaceDefaults"

const state = () => useWorkspaceStore.getState()
const add = async (token: string, name = "L3 Info") => {
  const saved = await workspaceActions.addCalendar({ token, name })
  if (!saved) throw new Error("Not saved")
  return saved.value
}

beforeEach(async () => {
  await openTestWorkspace()
})

describe("calendars", () => {
  it("adds, renames, recolours, toggles and removes", async () => {
    const saved = await workspaceActions.addCalendar({
      token: "token-one",
      name: "  L3 Info  ",
      schoolName: "Université X",
    })
    const { id } = saved!.value
    expect(state().calendars).toEqual([saved!.value])
    expect(saved!.value).toEqual({
      id,
      token: "token-one",
      name: "L3 Info",
      schoolName: "Université X",
      visible: true,
      color: CALENDAR_COLORS[0],
    })

    await workspaceActions.renameCalendar(id, " Mon master ")
    await workspaceActions.renameCalendar(id, "   ")
    await workspaceActions.recolorCalendar(id, "#10b981")
    await workspaceActions.recolorCalendar(id, "javascript:x")
    await workspaceActions.toggleCalendar(id)
    expect(state().calendars[0]).toMatchObject({
      name: "Mon master",
      color: "#10B981",
      visible: false,
    })

    await workspaceActions.applySyncResults(
      [makeSynced("token-one", "Srv", [makeEventData()])],
      "2026-12-11T10:00:00.000Z",
    )
    expect(state().eventCache["token-one"]?.events).toHaveLength(1)
    expect(state().calendars[0]).toMatchObject({
      name: "Srv",
      color: "#10B981",
      lastSyncedAt: "2026-12-11T10:00:00.000Z",
    })

    await workspaceActions.removeCalendar(id)
    expect(state().calendars).toEqual([])
    expect(state().eventCache).toEqual({})
  })

  it("adds a calendar and its first events at once", async () => {
    const seen: number[] = []
    const stop = useWorkspaceStore.subscribe(({ calendars, eventCache }) => {
      if (calendars.length)
        seen.push(eventCache["token-one"]?.events.length ?? 0)
    })
    const saved = await workspaceActions.addCalendar(
      { token: "token-one", name: "L3" },
      {
        result: makeSynced("token-one", "L3 Srv", [makeEventData()]),
        syncedAt: "2026-12-11T10:00:00.000Z",
      },
    )
    stop()
    expect(saved?.value.name).toBe("L3 Srv")
    expect(seen.at(-1)).toBe(1)
  })

  it("shows a hidden calendar again instead of adding its token twice", async () => {
    const first = await add("token-one", "A")
    await workspaceActions.toggleCalendar(first.id)
    const second = await add("token-one", "B")
    expect(state().calendars).toHaveLength(1)
    expect(second).toEqual(first)
  })

  it("gives one id to a calendar that two tabs add together", async () => {
    const [a, b] = await Promise.all([add("token-one"), add("token-one")])
    expect(a.id).toBe(b.id)
    expect(state().calendars).toHaveLength(1)
  })

  it("assigns distinct colours in turn", async () => {
    const a = await add("token-one")
    const b = await add("token-two")
    expect(b.color).not.toBe(a.color)
  })

  it("holds 30 calendars, in the order they were added", async () => {
    const tokens = Array.from(
      { length: MAX_CALENDARS },
      (_, i) => `token-${String(i).padStart(4, "0")}`,
    )
    expect(tokens).toHaveLength(30)
    for (const token of tokens) await add(token)
    expect(state().calendars.map((c) => c.token)).toEqual(tokens)
    await expect(add("token-extra")).rejects.toThrow()
    expect((await add("token-0000")).token).toBe("token-0000")
    expect(state().calendars).toHaveLength(30)
  })
})

describe("refresh", () => {
  it("names a calendar like the server, or by default when it has no name", async () => {
    await add("token-one", "Ancien nom")
    const nameAfter = async (name: string, minute: number) => {
      await workspaceActions.applySyncResults(
        [makeSynced("token-one", name)],
        `2026-12-11T10:0${minute}:00.000Z`,
      )
      return state().calendars[0]?.name
    }
    expect(await nameAfter("", 0)).toBe("Mon emploi du temps")
    expect(await nameAfter("  L3 · Renommé  ", 1)).toBe("L3 · Renommé")
    expect(await nameAfter("   ", 2)).toBe("Mon emploi du temps")
  })

  it("ignores an answer older than the saved one", async () => {
    await add("token-one")
    await workspaceActions.applySyncResults(
      [makeSynced("token-one", "Récent", [makeEventData({ uid: "new" })])],
      "2026-12-11T10:05:00.000Z",
    )
    const newer = state()
    await workspaceActions.applySyncResults(
      [makeSynced("token-one", "Ancien", [makeEventData({ uid: "old" })])],
      "2026-12-11T10:00:00.000Z",
    )
    expect(state().calendars).toEqual(newer.calendars)
    expect(state().eventCache).toEqual(newer.eventCache)
  })

  it("does not bring back a calendar removed meanwhile", async () => {
    const { id } = await add("token-one")
    await workspaceActions.removeCalendar(id)
    await workspaceActions.applySyncResults(
      [makeSynced("token-one", "L3")],
      "2026-12-11T10:05:00.000Z",
    )
    expect(state().calendars).toEqual([])
    expect(state().eventCache).toEqual({})
  })
})

describe("exam marks", () => {
  const course = (autoDetected: boolean) => ({
    uid: "ev-1",
    title: "Réseaux",
    examResolution: { autoDetected },
  })
  const NONE = {
    forcedUids: [],
    dismissedUids: [],
    forcedSubjects: [],
    dismissedSubjects: [],
  }
  const { setEventExamStatus } = workspaceActions

  it("marks or dismisses a single session", async () => {
    await setEventExamStatus(course(false), true, "occurrence")
    expect(state().examOverrides).toEqual({ ...NONE, forcedUids: ["ev-1"] })
    await setEventExamStatus(course(true), false, "occurrence")
    expect(state().examOverrides).toEqual({ ...NONE, dismissedUids: ["ev-1"] })
  })

  it("drops the mark when detection already gives the wanted status", async () => {
    await setEventExamStatus(course(true), false, "occurrence")
    await setEventExamStatus(course(true), true, "occurrence")
    expect(state().examOverrides).toEqual(NONE)
  })

  it("keeps a session mark that goes against its subject", async () => {
    await setEventExamStatus(course(false), true, "subject")
    await setEventExamStatus(course(false), false, "occurrence")
    expect(state().examOverrides).toEqual({
      ...NONE,
      forcedSubjects: ["réseaux"],
      dismissedUids: ["ev-1"],
    })
  })

  it("marks a whole subject and clears the session's own mark", async () => {
    await setEventExamStatus(course(false), true, "occurrence")
    const saved = await setEventExamStatus(course(false), true, "subject")
    expect(state().examOverrides).toEqual({
      ...NONE,
      forcedSubjects: ["réseaux"],
    })
    await setEventExamStatus(course(false), false, "subject")
    expect(state().examOverrides).toEqual({
      ...NONE,
      dismissedSubjects: ["réseaux"],
    })
    // The subject changed since: only the session's own mark comes back.
    await saved?.undo()
    expect(state().examOverrides).toEqual({
      ...NONE,
      forcedUids: ["ev-1"],
      dismissedSubjects: ["réseaux"],
    })
  })

  it("tells apart two ids that only differ after 299 characters", async () => {
    const ids = ["-a", "-b"].map((end) => `${"9".repeat(299)}${end}`)
    await workspaceActions.markExamByUid(ids[0]!)
    await workspaceActions.markExamByUid(` ${ids[1]} `)
    await workspaceActions.clearExamByUid(ids[1]!)
    expect(state().examOverrides).toEqual({ ...NONE, forcedUids: [ids[0]] })
  })

  it("marks a class whose id is too long for an account", async () => {
    const uid = "é".repeat(400)
    await workspaceActions.markExamByUid(uid)
    expect(state().examOverrides.forcedUids).toEqual([uid])
  })
})

describe("subjects", () => {
  const rawTitle = "INF3042_TD_G2"
  const key = normalizeSubjectKey(rawTitle)

  it("changes only the fields it is given", async () => {
    await workspaceActions.saveSubject({
      rawTitle,
      customTitle: "Algo",
      emoji: "💻",
      examRule: "forced",
    })
    await workspaceActions.saveSubject({ rawTitle, note: "PC", emoji: "" })
    expect(state().subjects).toEqual({
      [key]: { rawTitle, customTitle: "Algo", note: "PC" },
    })
    expect(state().examOverrides.forcedSubjects).toEqual([key])
    await workspaceActions.saveSubject({ rawTitle, examRule: "auto" })
    expect(state().examOverrides.forcedSubjects).toEqual([])
  })

  it("resets one subject, or all of them, and takes that back", async () => {
    const long = `${"UE-INF-".repeat(35)}LONG-TITLE`
    await workspaceActions.saveSubject({ rawTitle, note: "PC" })
    await workspaceActions.saveSubject({
      rawTitle: long,
      customTitle: "Court",
      examRule: "forced",
    })
    await workspaceActions.markExamByUid("ev-keep")
    const before = state()

    await workspaceActions.resetSubject(key)
    expect(Object.keys(state().subjects)).toEqual([normalizeSubjectKey(long)])
    const reset = await workspaceActions.resetAllSubjects()
    expect(state().subjects).toEqual({})
    expect(state().examOverrides.forcedSubjects).toEqual([])
    expect(state().examOverrides.forcedUids).toEqual(["ev-keep"])

    await reset?.undo()
    await workspaceActions.saveSubject({ rawTitle, note: "PC" })
    expect(state().subjects).toEqual(before.subjects)
    expect(state().examOverrides).toEqual(before.examOverrides)
  })
})
