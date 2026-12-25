import "fake-indexeddb/auto"
import type {
  RecordRef,
  Snapshot,
  SyncStorage,
} from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { describe, expect, it, vi } from "vitest"
import { ALL_CASES } from "../../../../../client-core/test/sync/simulator/allCases"
import { runCase } from "../../../../../client-core/test/sync/simulator/runCase"
import { drawScript } from "../../../../../client-core/test/sync/simulator/script"
import { runScript } from "../../../../../client-core/test/sync/simulator/world"
import { createMemoryBackend } from "../../calendar/store/workspaceBackend"
import { openAccountDatabase } from "./accountDatabase"
import { type AccountRows, recordKey, type RecordRow } from "./accountRows"
import { createAccountStore, isThere } from "./accountStore"

// The simulator of the sync engine (`client-core/test/sync/simulator`), with the
// storage of the website in the place of the one in memory.

const fail = () => {
  throw new Error("Not expected")
}
const BACKENDS = {
  device: () =>
    openAccountDatabase(`simulator-${crypto.randomUUID()}`, fail, fail),
  nothing: () => Promise.resolve(createMemoryBackend<AccountRows>()),
}
/** How many random scripts to run too, and the first one: see `web/README.md`. */
const { SIMULATOR_SCRIPTS = "0", SIMULATOR_FROM = "1" } = process.env
const SEEDS = Array.from(
  { length: Number(SIMULATOR_SCRIPTS) },
  (_, index) => Number(SIMULATOR_FROM) + index,
)

let keeps: keyof typeof BACKENDS = "nothing"

/** A store of the website is for one stay: the page is loaded again after it. */
async function openStay(before: readonly RecordRow[]) {
  const rows = await BACKENDS[keeps]()
  const store = createAccountStore(rows, { keeps, queueEdit })
  await store.begin(new Map())
  const { revision } = await store.storage.read([])
  const puts = before.map(({ kind, record, fields, calendar }) => ({
    do: "put" as const,
    kind,
    record,
    fields,
    ...(calendar !== undefined && { calendar }),
  }))
  await store.storage.apply(puts, revision)
  return {
    ...store,
    readAside: () => rows.transaction(({ all }) => all("aside")),
  }
}

/** What a device holds, from one stay to the next, as the simulator reads it. */
function createWebStorage(usual: SyncStorage): SyncStorage {
  let stay = openStay([])
  let stays = 0
  // As in one database: each transaction after the one before.
  let last: Promise<unknown> = Promise.resolve()
  const next = <T>(work: () => Promise<T>) => {
    const done = last.then(work)
    last = done.catch(() => undefined)
    return done
  }
  /** What was read before the end of a stay is about nothing of now. */
  const nameOf = (revision: number | string) => `${stays}/${revision}`

  // The scripts name an item by its place in the list, and a database gives the
  // items in the order of their ids. The storage of the simulator says which one
  // comes first.
  const inOrder = async (records: Snapshot["records"]) => {
    const places = (await usual.read("all")).records.map(recordKey)
    const placeOf = (one: RecordRef) => places.indexOf(recordKey(one))
    return records.toSorted((a, b) => placeOf(a) - placeOf(b))
  }

  return {
    keeps: "device",
    read: (wanted) =>
      next(async () => {
        const snapshot = await (await stay).storage.read(wanted)
        const { records } = snapshot
        return {
          ...snapshot,
          records: wanted === "all" ? await inOrder(records) : records,
          revision: nameOf(snapshot.revision),
        }
      }),
    readDownload: () => next(async () => (await stay).storage.readDownload()),
    apply: (operations, expected) =>
      next(async () => {
        const { storage, readState, readAside, close } = await stay
        const now = await readState()
        if (expected !== nameOf(now.revision)) return "stale"
        const aside = await readAside()
        const written = await storage.apply(operations, now.revision)
        if (written === "applied")
          await usual.apply(operations, (await usual.read([])).revision)
        const { status } = await readState()
        if (written !== "applied" || isThere(status)) return written
        close()
        stays += 1
        const isPutBack = operations.some((one) => one.do === "putBack")
        stay = openStay(isPutBack ? aside : [])
        await stay
        return written
      }),
  }
}

vi.mock("@timecalendar/client-core/sync/testing", async (importOriginal) => {
  const { createMemoryStorage } =
    await importOriginal<
      typeof import("@timecalendar/client-core/sync/testing")
    >()
  return { createMemoryStorage: () => createWebStorage(createMemoryStorage()) }
})

describe.each(["nothing", "device"] as const)(
  "the scripts of the simulator, in a browser that keeps %s",
  { timeout: 30_000 },
  (kept) => {
    it.each(ALL_CASES)("$name", async (one) => {
      keeps = kept
      const { failure, used } = await runCase(one)
      expect(failure).toBeNull()
      expect(used).toEqual(one.accepts)
    })

    it.each(SEEDS)("random script %i", async (seed) => {
      keeps = kept
      expect((await runScript(drawScript(seed))).failure).toBeNull()
    })
  },
)
