import "fake-indexeddb/auto"
import { Dexie, type Table } from "dexie"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import { openServer } from "../../sync/testing/oneServer"
import { storeContent } from "../../sync/testing/seriesContent"
import {
  ask,
  BASKETS,
  linesOf,
  moveBy,
  read,
  rename,
  requestOn,
  type Write,
} from "../../sync/testing/seriesElsewhere"
import { openTestWorkspace } from "../testing/workspace"
import {
  closeWorkspace,
  saveEdit,
  useWorkspaceStore,
  workspaceActions,
} from "./calendarStore"
import { DATABASE_NAME, openLocalDatabase } from "./localDatabase"
import { editSeries, seriesContentOf } from "./seriesEdits"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import { writeWorkspace } from "./workspaceWriter"

// An edit of this page moves dates. The screens hear of the moves and of the rows at the
// same time: with the moves first, a click would reach the date that has the old place.

const PLACES: [string, () => Promise<WorkspaceBackend>][] = [
  ["in memory", () => Promise.resolve(createMemoryBackend())],
  ["in this browser", () => openLocalDatabase(() => {})],
  ["in an account", async () => (await openServer().openBrowser()).workspace],
]

/** The next read of the screens in this table has its rows, and gives them once released. */
const holdRead = (name: string) => {
  const read = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  const prototype = Dexie.prototype as Dexie
  // oxlint-disable-next-line typescript/unbound-method -- called with its database below
  const tableOf = prototype.table
  const spy = vi.spyOn(prototype, "table").mockImplementation(function (
    this: Dexie,
    asked: string,
  ) {
    const table: Table<unknown, unknown> = tableOf.call(this, asked)
    if (asked !== name || Dexie.currentTransaction) return table
    spy.mockRestore()
    const toArray = table.toArray.bind(table)
    vi.spyOn(table, "toArray").mockImplementationOnce(() =>
      toArray().then((rows) => {
        read.resolve()
        return Dexie.Promise.resolve(released.promise).then(() => rows)
      }),
    )
    return table
  })
  return { read: read.promise, release: released.resolve }
}

const linesHere = () => linesOf(seriesContentOf(useWorkspaceStore.getState()))

describe.each(PLACES)("what an edit moves, %s", (place, open) => {
  let backend: WorkspaceBackend
  let write: Write
  beforeEach(async () => {
    vi.stubEnv("TZ", "Europe/Paris")
    vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
    backend = await openTestWorkspace(await open())
    write = (work) => writeWorkspace(backend, work)
    await write(storeContent(BASKETS))
    await vi.waitFor(() => expect(linesHere()).toHaveLength(5))
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await closeWorkspace()
    await Dexie.delete(DATABASE_NAME)
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  /** What the screens have each time that they hear of new moves. */
  const followMoves = () => {
    const seen: string[][] = []
    onTestFinished(
      useWorkspaceStore.subscribe((now, before) => {
        if (now.moves.length > before.moves.length)
          seen.push(linesOf(seriesContentOf(now)))
      }),
    )
    return seen
  }
  const moveAll = async (days: number, day: string) => {
    const request = await requestOn(write, day, moveBy(days))
    const asked = await ask(write, request)
    return () => workspaceActions.editSeries(request, asked, "all")
  }
  const [FIRST, LAST] = ["10-15 Basket", "11-12 Basket"]

  it("is on the screens with its rows, and its undo too", async () => {
    const seen = followMoves()
    const done = await (await moveAll(7, "10-29"))()
    if (done?.status !== "saved") throw new Error("Not saved")
    expect(seen).toHaveLength(1)
    expect(seen[0]).not.toContain(FIRST)
    expect(seen[0]).toContain("11-19 Basket")
    await done.undo()
    expect(seen).toHaveLength(2)
    expect(seen[1]).toContain(FIRST)
    expect(seen[1]).not.toContain("11-19 Basket")
  })

  it("is with the rows of every edit that is written, while others wait", async () => {
    const seen = followMoves()
    const move = await moveAll(7, "10-29")
    const [done] = await Promise.all([
      move(),
      saveEdit((tx) => tx.all("tasks")),
    ])
    expect(done?.status).toBe("saved")
    for (const lines of seen) expect(lines).not.toContain(FIRST)
    expect(linesHere()).toContain("11-19 Basket")
  })

  // The memory has no end that can fail.
  const isStored = place !== "in memory"
  it.runIf(isStored)(
    "shows nothing of an edit that fails at its end",
    async () => {
      vi.spyOn(console, "error").mockReturnValue()
      const seen = followMoves()
      const move = await moveAll(7, "10-29")
      const transaction = backend.transaction.bind(backend)
      const shown: string[][] = []
      onTestFinished(
        useWorkspaceStore.subscribe((now) =>
          shown.push(linesOf(seriesContentOf(now))),
        ),
      )
      vi.spyOn(backend, "transaction").mockImplementation((work) =>
        transaction(async (tables) => {
          await work(tables)
          throw new Error("The end fails")
        }),
      )
      expect(await move()).toBeNull()
      expect(seen).toEqual([])
      for (const lines of shown) expect(lines).toContain(FIRST)
      expect(linesHere()).toContain(LAST)
    },
  )

  it.runIf(isStored)(
    "is with its rows when a read from before it ends in the middle of it",
    async () => {
      const seen = followMoves()
      const move = await moveAll(7, "10-29")
      const before = holdRead(
        place === "in an account" ? "personalEvent" : "personalEvents",
      )
      await write((tx) => tx.set("personalEvents", "basket", { title: "Judo" }))
      await before.read
      const transaction = backend.transaction.bind(backend)
      vi.spyOn(backend, "transaction").mockImplementationOnce((work) =>
        transaction(async (tables) => {
          const result = await work(tables)
          before.release()
          return result
        }),
      )
      await move()
      const now = linesOf(await read(write))
      expect(now[0]).toBe("10-22 Judo")
      expect(seen).toEqual([now])
      await vi.waitFor(() => expect(linesHere()).toEqual(now))
    },
  )

  it("leaves what another place wrote since", async () => {
    const move = await moveAll(7, "10-29")
    const other = backend.transaction.bind(backend)
    vi.spyOn(backend, "transaction").mockImplementationOnce(async (work) => {
      const written = await other(work)
      // This edit is saved, and its page does not know it yet.
      const request = await requestOn(write, "11-05", rename)
      const asked = await ask(write, request)
      await write(editSeries(request, asked, "all"))
      await new Promise((resolve) => setTimeout(resolve, 60))
      return written
    })
    await move()
    const now = linesOf(await read(write))
    expect(now[0]).toBe("10-22 Handball")
    await vi.waitFor(() => expect(linesHere()).toEqual(now))
  })
})
