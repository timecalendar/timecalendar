import type {
  EventFields,
  Repeat,
  SeenDate,
} from "@timecalendar/client-core/events"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { repeatsOf } from "../business/repeats"
import { BASKET, ON_FRIDAY } from "../testing/weeklySeries"
import { openTestWorkspace } from "../testing/workspace"
import {
  type SavedEdit,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import type { WorkspaceBackend } from "./workspaceBackend"
import { changePersonalEvent, removePersonalEvent } from "./workspaceEdits"
import type { PersonalEventRow } from "./workspaceRows"
import { writeWorkspace } from "./workspaceWriter"

const fields: EventFields = {
  title: "Dentiste",
  color: "#E91E63",
  time: {
    startsAt: new Date("2026-12-14T08:30:00.000Z"),
    endsAt: new Date("2026-12-14T09:00:00.000Z"),
  },
  location: "Centre-ville",
  description: null,
}

let otherTab: WorkspaceBackend
beforeEach(async () => {
  otherTab = await openTestWorkspace()
})

const rows = () => useWorkspaceStore.getState().personalEvents
const add = async () => {
  const saved = await workspaceActions.addPersonalEvent(fields)
  if (!saved) throw new Error("Not saved")
  return { id: saved.value, undo: saved.undo }
}

describe("the student's own events", () => {
  it("are added without a calendar, and an undo takes them back", async () => {
    const { id, undo } = await add()
    expect(rows()).toEqual([
      {
        id,
        title: "Dentiste",
        color: "#E91E63",
        time: {
          start: "2026-12-14T08:30:00.000Z",
          end: "2026-12-14T09:00:00.000Z",
        },
        location: "Centre-ville",
      },
    ])
    await undo()
    expect(rows()).toEqual([])
  })

  it("change in the given fields only, in two tabs at once", async () => {
    const { id } = await add()
    const changed = await workspaceActions.changePersonalEvent(id, {
      title: "Orthodontiste",
      location: null,
    })
    await writeWorkspace(
      otherTab,
      changePersonalEvent(id, { color: "#4CAF50", description: "À jeun" }),
    )
    expect(changed?.value).toBe(true)
    expect(rows()).toMatchObject([
      {
        title: "Orthodontiste",
        location: null,
        color: "#4CAF50",
        description: "À jeun",
      },
    ])
    await changed?.undo()
    expect(rows()).toMatchObject([
      {
        title: "Dentiste",
        location: "Centre-ville",
        color: "#4CAF50",
        description: "À jeun",
      },
    ])
  })

  describe("once another tab changed them, and before the screen heard of it", () => {
    const seen: SeenDate = {
      event: ON_FRIDAY.id,
      isOnce: true,
      shownAt: new Date(ON_FRIDAY.time.start),
      name: { event: BASKET.id, day: "2026-10-22" },
    }
    const FRIDAYS = { ...(BASKET.repeat as Repeat), from: "2026-10-23" }
    const store = (...events: PersonalEventRow[]) =>
      writeWorkspace(otherTab, async (tx) => {
        for (const row of events) await tx.add("personalEvents", row)
      })
    const failure = () => useWorkspaceStore.getState().failure

    it("change where the student saw them", async () => {
      await store(ON_FRIDAY)
      const title = "Handball"
      const saved = await workspaceActions.changeOnce(seen, { title })
      expect(saved?.value).toBe(true)
      expect(rows()).toMatchObject([{ id: ON_FRIDAY.id, title }])
    })

    it.each<[string, PersonalEventRow[]]>([
      ["it repeats from its day", [{ ...ON_FRIDAY, repeat: FRIDAYS }]],
      ["it repeats on other days", [{ ...ON_FRIDAY, repeat: BASKET.repeat! }]],
      ["it is gone", [BASKET]],
    ])("do not change when %s", async (_, events) => {
      await store(...events)
      const before = rows()
      const saved = await workspaceActions.changeOnce(seen, { title: "Judo" })
      expect(saved?.value).toBe(false)
      expect(rows()).toEqual(before)
    })

    it.each<[string, { repeat?: Repeat }]>([
      ["alone", {}],
      ["with a rule", { repeat: BASKET.repeat as Repeat }],
    ])(
      "are added again only when nothing is left of them, %s",
      async (_, rule) => {
        const lost = {
          seen: { ...seen, event: "older-id" },
          withItsSeries: "repeat" in rule,
        }
        await store(ON_FRIDAY)
        const again = { ...fields, ...rule }
        expect(await workspaceActions.addPersonalEvent(again, lost)).toBeNull()
        expect(rows()).toHaveLength(1)
        expect(failure()).toEqual({ reason: "eventChanged" })
        await writeWorkspace(otherTab, removePersonalEvent(ON_FRIDAY.id))
        expect(
          await workspaceActions.addPersonalEvent(again, lost),
        ).not.toBeNull()
        expect(rows()).toMatchObject([{ title: "Dentiste" }])
      },
    )

    it.each<[string, SeenDate]>([
      ["a date of a series", seen],
      [
        "an event that showed once, and repeats since under another id",
        { ...seen, event: BASKET.id, name: null },
      ],
      [
        "what “Jamais” left alone of an older series, and repeats since",
        {
          ...seen,
          event: BASKET.id,
          name: { event: "older", day: "2026-10-22" },
        },
      ],
      [
        "a part of an older series that is a series of its own since",
        {
          ...seen,
          event: BASKET.id,
          isOnce: false,
          name: { event: "older", day: "2026-10-22" },
        },
      ],
    ])("are not added again with a rule, as %s", async (_, on) => {
      await store({
        ...BASKET,
        id: "later",
        time: {
          start: "2026-11-05T17:30:00.000Z",
          end: "2026-11-05T19:00:00.000Z",
        },
        repeat: { ...(BASKET.repeat as Repeat), from: "2026-11-05" },
        partOf: { event: BASKET.id, day: "2026-11-05" },
      })
      const again = { ...fields, repeat: BASKET.repeat as Repeat }
      const lost = { seen: on, withItsSeries: true }
      expect(await workspaceActions.addPersonalEvent(again, lost)).toBeNull()
      expect(rows()).toHaveLength(1)
      expect(failure()).toEqual({ reason: "eventChanged" })
    })
  })

  it("come back as the other tab left them when a removal is undone", async () => {
    const { id } = await add()
    await writeWorkspace(
      otherTab,
      changePersonalEvent(id, { title: "Orthodontiste" }),
    )
    const removed = await workspaceActions.removePersonalEvent(id)
    expect(rows()).toEqual([])
    await removed?.undo()
    expect(rows()).toMatchObject([
      { id, title: "Orthodontiste", location: "Centre-ville" },
    ])
  })

  it("stay when their addition is undone after an edit elsewhere", async () => {
    const { id, undo } = await add()
    await writeWorkspace(
      otherTab,
      changePersonalEvent(id, { title: "Orthodontiste" }),
    )
    await undo()
    expect(rows()).toMatchObject([{ id, title: "Orthodontiste" }])
  })

  it("say so when another tab removed them", async () => {
    const { id } = await add()
    await writeWorkspace(otherTab, removePersonalEvent(id))
    const changed = await workspaceActions.changePersonalEvent(id, {
      title: "Orthodontiste",
    })
    const removed = await workspaceActions.removePersonalEvent(id)
    expect([changed?.value, removed?.value]).toEqual([false, false])
    expect(rows()).toEqual([])
  })
})

it("the undo of an added event is refused once it has a task", async () => {
  const { id, undo } = await add()
  const task = { id: "card", owner: id, text: "Carte vitale", done: false }
  await writeWorkspace(otherTab, (tx) =>
    tx.add("tasks", { ...task, position: "V" }),
  )
  const reported = vi.spyOn(console, "error").mockReturnValue()
  await undo()
  reported.mockRestore()
  expect(rows()).toMatchObject([{ id }])
  expect(useWorkspaceStore.getState()).toMatchObject({
    tasks: [task],
    failure: { reason: "undoRefused" },
  })
})

// The form writes one event: on a date of a series, it would write them all, or take the
// day out of the family that needs it.
describe("an event that repeats", () => {
  const title = "Handball"
  const store = (row: PersonalEventRow) =>
    writeWorkspace(otherTab, (tx) => tx.add("personalEvents", row))

  it.each<[string, PersonalEventRow, PersonalEventRow | null]>([
    ["is refused", BASKET, null],
    ["is refused on a changed date", ON_FRIDAY, BASKET],
    [
      "is refused when its rule is a newer one",
      { ...BASKET, repeat: { unit: "moon" } },
      null,
    ],
  ])("%s, and nothing is written", async (_name, row, other) => {
    await store(row)
    if (other) await store(other)
    const before = rows()
    const reported = vi.spyOn(console, "error").mockReturnValue()
    expect(await workspaceActions.changePersonalEvent(row.id, { title })).toBe(
      null,
    )
    expect(await workspaceActions.removePersonalEvent(row.id)).toBe(null)
    expect(useWorkspaceStore.getState().failure).not.toBeNull()
    expect(reported).toHaveBeenCalled()
    reported.mockRestore()
    expect(rows()).toEqual(before)
  })

  it("keeps a moved date of a later part whose zone this browser does not know", async () => {
    const day = "2026-10-22"
    const moved = { event: BASKET.id, day: "2026-10-29" }
    await store(BASKET)
    await store({
      ...BASKET,
      id: "part",
      repeat: { ...BASKET.repeat, from: day, zone: "Mars/Olympus" },
      partOf: { event: BASKET.id, day },
    })
    await store({ ...ON_FRIDAY, partOf: moved })
    const repeats = repeatsOf(rows())
    expect(repeats.get(ON_FRIDAY.id)).toEqual({
      rule: null,
      isOwn: true,
      isChanged: false,
    })
    const reported = vi.spyOn(console, "error").mockReturnValue()
    expect(
      await workspaceActions.changePersonalEvent(ON_FRIDAY.id, { title }),
    ).toBeNull()
    reported.mockRestore()

    // Deleted, it leaves a mark: a device that knows the zone does not show it again.
    const request = {
      event: ON_FRIDAY.id,
      isOnce: true,
      shownAt: new Date(ON_FRIDAY.time.start),
      name: null,
      edit: { do: "delete" as const },
    }
    const asked = (await workspaceActions.askSeries(request))?.value
    expect(asked?.question).toMatchObject({ ask: "nothing", answer: "this" })
    await workspaceActions.editSeries(request, asked!, "this")
    expect(rows().map(({ id }) => id)).not.toContain(ON_FRIDAY.id)
    expect(useWorkspaceStore.getState().dateMarks).toMatchObject([
      { date: moved, hidden: true },
    ])
  })

  it("stays when what is left of it is not on the day of the screen", async () => {
    await store(BASKET)
    // "Jamais", on another device: the first date keeps the id.
    await writeWorkspace(otherTab, (tx) =>
      tx.set("personalEvents", BASKET.id, { repeat: null }),
    )
    const reported = vi.spyOn(console, "error").mockReturnValue()
    const remove = (day: string) =>
      workspaceActions.removePersonalEvent(BASKET.id, {
        shownAt: new Date(`${day}T18:30:00`),
        tasks: [],
      })
    expect(await remove("2026-10-29")).toBeNull()
    reported.mockRestore()
    expect(useWorkspaceStore.getState().failure).toEqual({
      reason: "eventChanged",
    })
    expect(rows()).toHaveLength(1)
    expect((await remove("2026-10-15"))?.value).toBe(true)
    expect(rows()).toEqual([])
  })

  it("is an ordinary one once no series gives its day", async () => {
    await store(ON_FRIDAY)
    await workspaceActions.changePersonalEvent(ON_FRIDAY.id, { title })
    expect(rows()).toMatchObject([{ title }])
    await workspaceActions.removePersonalEvent(ON_FRIDAY.id)
    expect(rows()).toEqual([])
  })
})

// Another tab, or another device of the account, makes the event repeat between an edit
// and its undo.
describe("the undo of an edit, once the event repeats", () => {
  const { title, time } = fields
  const makeWeekly = (id: string) =>
    writeWorkspace(otherTab, (tx) =>
      tx.set("personalEvents", id, { repeat: BASKET.repeat }),
    )

  it.each<[string, (id: string) => Promise<SavedEdit<unknown> | null>]>([
    [
      "its title",
      (id) => workspaceActions.changePersonalEvent(id, { title: "Handball" }),
    ],
    [
      "its hours",
      (id) =>
        workspaceActions.changePersonalEvent(id, {
          time: { ...time, endsAt: new Date("2026-12-14T10:00:00.000Z") },
        }),
    ],
  ])("is refused for %s, and says so", async (_name, edit) => {
    const { id } = await add()
    const saved = await edit(id)
    await makeWeekly(id)
    const before = rows()
    const reported = vi.spyOn(console, "error").mockReturnValue()
    await saved!.undo()
    reported.mockRestore()
    expect(rows()).toEqual(before)
    expect(useWorkspaceStore.getState().failure).toEqual({
      reason: "undoRefused",
    })
  })

  it("is refused for its addition, and says so", async () => {
    const { id, undo } = await add()
    await makeWeekly(id)
    const reported = vi.spyOn(console, "error").mockReturnValue()
    await undo()
    reported.mockRestore()
    expect(rows()).toMatchObject([{ id, title, repeat: BASKET.repeat }])
    expect(useWorkspaceStore.getState().failure).toEqual({
      reason: "undoRefused",
    })
  })

  it("is refused for a changed date that a series gives again", async () => {
    await writeWorkspace(otherTab, (tx) => tx.add("personalEvents", ON_FRIDAY))
    const saved = await workspaceActions.changePersonalEvent(ON_FRIDAY.id, {
      title: "Handball",
    })
    await writeWorkspace(otherTab, (tx) => tx.add("personalEvents", BASKET))
    const reported = vi.spyOn(console, "error").mockReturnValue()
    await saved!.undo()
    reported.mockRestore()
    expect(rows()).toContainEqual({ ...ON_FRIDAY, title: "Handball" })
    expect(useWorkspaceStore.getState().failure).toEqual({
      reason: "undoRefused",
    })
  })

  it("still brings back a deleted task, which writes nothing of the event", async () => {
    const { id } = await add()
    const row = { owner: id, done: false, position: "a0" }
    const task = { ...row, id: "card", text: "Carte" }
    await writeWorkspace(otherTab, (tx) => tx.add("tasks", task))
    const removed = await workspaceActions.removeTask(task.id)
    await makeWeekly(id)
    const before = rows()
    await removed!.undo()
    const { tasks, failure } = useWorkspaceStore.getState()
    expect([tasks, failure]).toEqual([[task], null])
    expect(rows()).toEqual(before)
  })
})
