import "fake-indexeddb/auto"
import { describe, expect, it } from "vitest"
import {
  applyRefresh,
  replaceCalendar,
} from "../../calendar/store/missingCalendars"
import type { WorkspaceBackend } from "../../calendar/store/workspaceBackend"
import {
  addCalendar,
  renameCalendar,
} from "../../calendar/store/workspaceEdits"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { JOINED } from "../testing/memory"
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

type Opened = Awaited<ReturnType<typeof openMissing>>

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

  describe("that the account has", () => {
    /** The rows to send, with the link that each one would carry. */
    const linksOf = async ({ storage }: Pick<Opened, "storage">) => {
      const { queue, records } = await storage.read("all")
      return queue.map(({ kind, record, action, fields }) => ({
        kind,
        record,
        action,
        fields: fields.toSorted(),
        link: records.find((one) => one.record === record)?.calendar?.token,
      }))
    }

    /** Joined, and everything sent. */
    const openSent = async (calendar?: null) => {
      const opened = await openMissing()
      const { storage, id } = opened
      const { queue, revision } = await storage.read("all")
      await storage.apply(
        [
          { do: "remember", memory: JOINED },
          { do: "unqueue", ids: queue.map((row) => row.id) },
          ...(calendar === null
            ? ([
                {
                  do: "put",
                  kind: "calendar",
                  record: id,
                  fields: {},
                  calendar,
                },
              ] as const)
            : []),
        ],
        revision,
      )
      return opened
    }
    const addAgain = ({ screen, id }: Pick<Opened, "id" | "screen">) =>
      writeWorkspace(
        screen,
        replaceCalendar(
          { id, token: "old-token" },
          { token: "new-token", name: "L3" },
          { result: answerOf("new-token"), syncedAt: at(2) },
        ),
      )

    it.each([undefined, null])(
      "sends its new link, and the old one after an undo (%s)",
      async (calendar) => {
        const opened = await openSent(calendar)
        const { id, screen, rows } = opened
        const missing = await rows()
        const sent = { kind: "calendar", record: id, action: "create" }

        const { value } = await addAgain(opened)
        expect(await linksOf(opened)).toEqual([
          { ...sent, fields: ["visible"], link: "new-token" },
        ])

        await writeWorkspace(screen, value.undo!)
        expect(await linksOf(opened)).toEqual([
          { ...sent, fields: ["visible"], link: "old-token" },
        ])
        expect(await rows()).toEqual(missing)
      },
    )

    it("sends the name that waited with its new link", async () => {
      const opened = await openSent()
      await writeWorkspace(opened.screen, renameCalendar(opened.id, "Maths"))
      await addAgain(opened)
      expect(await linksOf(opened)).toMatchObject([
        { action: "create", fields: ["name", "visible"], link: "new-token" },
      ])
      expect((await opened.rows()).calendars).toMatchObject([{ name: "Maths" }])
    })
  })
})
