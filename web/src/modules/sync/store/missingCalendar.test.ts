import "fake-indexeddb/auto"
import type { Fields, SyncOperation } from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { describe, expect, it } from "vitest"
import {
  applyRefresh,
  replaceCalendar,
} from "../../calendar/store/missingCalendars"
import {
  createMemoryBackend,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import {
  addCalendar,
  recolorCalendar,
  removeCalendar,
  renameCalendar,
  toggleCalendar,
} from "../../calendar/store/workspaceEdits"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { join, JOINED } from "../testing/memory"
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
  await join(storage)
  const screen: WorkspaceBackend = {
    ...workspace,
    account: { leavesNoTrace: false, check: () => {} },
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

  it("is added again in its place, for good", async () => {
    const { screen, id, rows } = await openMissing()
    const { value } = await writeWorkspace(
      screen,
      replaceCalendar(
        { id, token: "old-token" },
        { token: "new-token", name: "L3" },
        { result: answerOf("new-token"), syncedAt: at(2) },
      ),
    )
    expect(value.undo).toBeNull()
    const replaced = await rows()
    expect(replaced.calendars).toMatchObject([{ id, token: "new-token" }])
    expect(replaced.calendars[0]).not.toHaveProperty("missingAt")
    expect(replaced.timetables).toMatchObject([
      { token: "new-token", events: [{ uid: "new-token-class" }] },
    ])
  })

  it("keeps its last classes in a full storage until the first refresh of the new one", async () => {
    const { screen, id, rows } = await openMissing()
    await writeWorkspace(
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
  })

  describe("that the account has", () => {
    /** The rows to send, with the link that each one would carry. */
    const linksOf = async ({ storage }: Pick<Opened, "storage">) => {
      const { queue, records } = await storage.read("all")
      return queue.map(({ kind, record, action, fields }) => {
        const item = records.find((one) => one.record === record)
        return {
          kind,
          record,
          action,
          set: Object.fromEntries(
            fields.map((name) => [name, item?.fields[name]]),
          ),
          link: item?.calendar?.token,
        }
      })
    }
    const apply = async (
      { storage }: Pick<Opened, "storage">,
      ...operations: SyncOperation[]
    ) => {
      const { revision } = await storage.read([])
      expect(await storage.apply(operations, revision)).toBe("applied")
    }
    const unqueueAll = async (opened: Opened) =>
      apply(opened, {
        do: "unqueue",
        ids: (await opened.queued()).map((row) => row.id),
      })
    /** What an answer of the server says of the calendar `id`. */
    const received = (
      id: string,
      token: string | null | undefined,
      fields: Fields = {},
    ): SyncOperation => {
      const calendar = token
        ? {
            id: `server-${token}`,
            token,
            name: "L3 Info",
            schoolName: null,
            schoolId: null,
            lastUpdatedAt: at(0),
            createdAt: at(0),
          }
        : null
      return {
        do: "put",
        kind: "calendar",
        record: id,
        fields,
        ...(token !== undefined && { calendar }),
      }
    }

    /** Joined, and everything sent. */
    const openSent = async (token?: null) => {
      const opened = await openMissing()
      await unqueueAll(opened)
      await apply(
        opened,
        { do: "remember", memory: JOINED },
        received(opened.id, token),
      )
      return opened
    }
    const addAgain = (
      { screen, id }: Pick<Opened, "id" | "screen">,
      token = "new-token",
    ) =>
      writeWorkspace(
        screen,
        replaceCalendar({ id, token: "old-token" }, { token, name: "L3" }),
      )
    const sent = { kind: "calendar", action: "create", link: "new-token" }

    it.each([undefined, null])(
      "sends its new link, and is shown (%s)",
      async (token) => {
        const opened = await openSent(token)
        const { id, screen } = opened
        await writeWorkspace(screen, toggleCalendar(id))
        await unqueueAll(opened)
        await addAgain(opened)
        expect(await linksOf(opened)).toEqual([
          { ...sent, record: id, set: { visible: true } },
        ])
      },
    )

    it("says that it is shown, though the account never did", async () => {
      const opened = await openSent()
      const { calendar } = (await opened.storage.read("all")).records[0]!
      const { id: record } = opened
      const bare = { kind: "calendar", record, fields: {}, calendar } as const
      await apply(
        opened,
        { do: "erase", parts: ["records"] },
        { do: "put", ...bare },
      )
      await addAgain(opened)
      expect(await linksOf(opened)).toMatchObject([
        { ...sent, set: { visible: true } },
      ])
    })

    it("sends the name that waited with its new link", async () => {
      const opened = await openSent()
      await writeWorkspace(opened.screen, renameCalendar(opened.id, "Maths"))
      await addAgain(opened)
      expect(await linksOf(opened)).toEqual([
        { ...sent, record: opened.id, set: { name: "Maths", visible: true } },
      ])
      expect((await opened.rows()).calendars).toMatchObject([{ name: "Maths" }])
    })

    it("leaves a value that the server refused as it is", async () => {
      const opened = await openSent()
      const { screen, id, queued } = opened
      await writeWorkspace(screen, recolorCalendar(id, "#ABCD45"))
      const [color] = await queued()
      const refused = [{ field: "color", reason: "invalid" }] as const
      await apply(opened, { do: "queue", row: { ...color!, refused } })
      await writeWorkspace(screen, renameCalendar(id, "Maths"))
      await addAgain(opened)
      expect(await queued()).toMatchObject([
        { action: "set", fields: ["color"], refused },
        { action: "create", refused: [] },
      ])
      expect((await linksOf(opened))[1]).toMatchObject({
        set: { name: "Maths", visible: true },
      })
    })

    it("sends its link once, whatever is changed after it", async () => {
      const opened = await openSent()
      const { screen, id, queued } = opened
      await addAgain(opened)
      const change = async (day: number) => {
        await writeWorkspace(
          screen,
          applyRefresh({
            calendars: [answerOf("new-token")],
            missing: [],
            syncedAt: at(day),
          }),
        )
        await writeWorkspace(screen, renameCalendar(id, `Name ${day}`))
        await writeWorkspace(screen, recolorCalendar(id, `#10B98${day}`))
        return (await queued()).map(({ action }) => action)
      }
      expect(await change(2)).toEqual(["create", "set", "set"])
      await unqueueAll(opened)
      await apply(opened, received(id, "new-token"))
      expect(await change(3)).toEqual(["set", "set"])
    })

    it("sends no old link for an undo that was offered before the account", async () => {
      const local = createMemoryBackend()
      const calendar = await writeWorkspace(
        local,
        addCalendar({ token: "old-token", name: "L3" }),
      )
      const { id } = calendar.value
      await writeWorkspace(
        local,
        applyRefresh({
          calendars: [],
          missing: ["old-token"],
          syncedAt: at(1),
        }),
      )
      const { value } = await addAgain({ screen: local, id })

      const opened = await openSent()
      await apply(
        opened,
        { do: "erase", parts: ["records"] },
        received(id, "new-token"),
      )
      const before = await opened.rows()
      await writeWorkspace(opened.screen, value.undo!)
      expect(await opened.rows()).toEqual(before)
      expect(await opened.queued()).toEqual([])
    })

    it("stays as the student added it while its link waits", async () => {
      const opened = await openSent(null)
      const { id, storage, rows, queued } = opened
      await addAgain(opened)
      const [before, queue] = [await rows(), await queued()]
      // The page of a download, then a whole one, where the engine gives the
      // calendar of this browser.
      await apply(opened, received(id, undefined, { color: "#0F766E" }))
      const { records } = await storage.read("all")
      await apply(
        opened,
        { do: "erase", parts: ["records"] },
        ...records.map((one) => ({ do: "put" as const, ...one })),
      )
      expect(await rows()).toEqual({
        ...before,
        calendars: [{ ...before.calendars[0], color: "#0F766E" }],
      })
      expect(await queued()).toEqual(queue)
      expect(await linksOf(opened)).toMatchObject([sent])
    })

    describe("and that another device added again", () => {
      it("is no longer missing", async () => {
        const opened = await openSent()
        await apply(opened, received(opened.id, null))
        expect((await opened.rows()).calendars).toMatchObject([
          { token: "old-token", missingAt: at(1) },
        ])
        await apply(opened, received(opened.id, "new-token"))
        const { calendars } = await opened.rows()
        expect(calendars).toMatchObject([{ id: opened.id, token: "new-token" }])
        expect(calendars[0]).not.toHaveProperty("missingAt")
      })

      const KEPT = "22222222-2222-4222-8222-222222222222"
      const move = (from: string) =>
        ({ do: "moveCalendar", from, to: KEPT }) as const
      it.each<[string, (id: string) => SyncOperation[]]>([
        ["in a page", (id) => [received(id, "new-token")]],
        [
          "in a whole download",
          (id) => [
            { do: "erase", parts: ["records"] },
            received(id, "new-token"),
          ],
        ],
        ["under another id", (id) => [received(KEPT, "new-token"), move(id)]],
        [
          "under another id that comes last",
          (id) => [move(id), received(KEPT, "new-token")],
        ],
      ])("keeps its last classes until the new ones, %s", async (_, answer) => {
        const opened = await openSent()
        const { screen, rows, id } = opened
        await apply(opened, ...answer(id))
        const timetables = async () => (await rows()).timetables
        const last = {
          token: "new-token",
          events: [{ uid: "old-token-class" }],
          ofReplaced: true,
        }
        expect(await timetables()).toMatchObject([last])
        await writeWorkspace(screen, () => Promise.resolve(), {
          withTimetables: false,
        })
        expect(await timetables()).toMatchObject([last])

        await writeWorkspace(
          screen,
          applyRefresh({
            calendars: [answerOf("new-token")],
            missing: [],
            syncedAt: at(3),
          }),
        )
        const [only, ...others] = await timetables()
        expect(only).toMatchObject({ events: [{ uid: "new-token-class" }] })
        expect(only).not.toHaveProperty("ofReplaced")
        expect(others).toEqual([])
      })

      it("takes the calendar of the one that came first, with the classes", async () => {
        const opened = await openSent()
        await addAgain(opened, "second-token")
        await unqueueAll(opened)
        await apply(opened, received(opened.id, "new-token"))
        expect((await opened.rows()).timetables).toMatchObject([
          { token: "new-token", events: [{ uid: "old-token-class" }] },
        ])
      })

      it.each(["here", "elsewhere"])(
        "lets its last classes go when it is removed %s",
        async (where) => {
          const opened = await openSent()
          const { id, screen } = opened
          await apply(opened, received(id, "new-token"))
          if (where === "here") await writeWorkspace(screen, removeCalendar(id))
          else
            await apply(opened, { do: "remove", kind: "calendar", record: id })
          expect(await opened.rows()).toEqual({ calendars: [], timetables: [] })
        },
      )
    })
  })
})
