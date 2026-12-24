import "fake-indexeddb/auto"
import { describe, expect, it } from "vitest"
import {
  applyRefresh,
  replaceCalendar,
} from "../../calendar/store/missingCalendars"
import type { WorkspaceBackend } from "../../calendar/store/workspaceBackend"
import { addCalendar } from "../../calendar/store/workspaceEdits"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { queueEdit } from "../testing/queueEdit"
import { openAccountDatabase } from "./accountDatabase"
import { createAccountStore } from "./accountStore"

const at = (minute: number) => `2026-12-11T10:0${minute}:00.000Z`
const answerOf = (token: string) =>
  makeSynced(token, "L3", [makeEventData({ uid: `${token}-class` })])
const fail = () => {
  throw new Error("Not expected")
}

/** An account whose only calendar is missing on the server. */
async function openMissing() {
  const { storage, workspace, begin } = createAccountStore(
    await openAccountDatabase(`test-${crypto.randomUUID()}`, fail, fail),
    { keeps: "device", queueEdit },
  )
  await begin(new Map())
  const screen: WorkspaceBackend = {
    ...workspace,
    account: { leavesNoTrace: false, keptIn: null, leave: fail },
  }
  const { value } = await writeWorkspace(
    screen,
    addCalendar(
      { token: "old-token", name: "L3" },
      { result: answerOf("old-token"), syncedAt: at(0) },
    ),
  )
  const queued = async () => (await storage.read("all")).queue
  const before = await queued()
  await writeWorkspace(
    screen,
    applyRefresh({
      calendars: [],
      missing: ["old-token"],
      syncedAt: at(1),
    }),
  )
  const rows = () =>
    screen.transaction(async ({ all }) => ({
      calendars: await all("calendars"),
      timetables: await all("timetables"),
    }))
  return { screen, storage, id: value.id, before, queued, rows }
}

describe("a missing calendar in an account", () => {
  it("is known in this browser only, and nothing of it is sent", async () => {
    const { rows, before, queued, storage } = await openMissing()
    expect((await rows()).calendars).toMatchObject([
      { token: "old-token", missingAt: at(1), lastSyncedAt: at(0) },
    ])
    expect(await queued()).toEqual(before)
    const { records } = await storage.read("all")
    expect(records[0]!.fields).not.toHaveProperty("missingAt")
  })

  it("is added again in its place, and comes back after an undo", async () => {
    const { screen, id, rows } = await openMissing()
    const missing = await rows()
    const { value } = await writeWorkspace(
      screen,
      replaceCalendar(
        { id, token: "old-token" },
        { token: "new-token", name: "L3" },
        { result: answerOf("new-token"), syncedAt: at(2) },
      ),
    )
    const replaced = await rows()
    expect(replaced.calendars).toMatchObject([{ id, token: "new-token" }])
    expect(replaced.calendars[0]).not.toHaveProperty("missingAt")
    expect(replaced.timetables).toMatchObject([
      { token: "new-token", events: [{ uid: "new-token-class" }] },
    ])

    await writeWorkspace(screen, value.undo!)
    expect(await rows()).toEqual(missing)
  })

  it("keeps its last classes in a full storage until the first refresh of the new one", async () => {
    const { screen, id, rows } = await openMissing()
    const missing = await rows()
    const { value } = await writeWorkspace(
      screen,
      replaceCalendar(
        { id, token: "old-token" },
        { token: "new-token", name: "L3" },
      ),
    )
    await writeWorkspace(screen, () => Promise.resolve(), {
      withTimetables: false,
    })
    expect((await rows()).timetables).toMatchObject([
      { token: "new-token", events: [{ uid: "old-token-class" }] },
    ])
    await writeWorkspace(screen, value.undo!)
    expect(await rows()).toEqual(missing)
  })
})
