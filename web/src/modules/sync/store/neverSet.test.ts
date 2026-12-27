import "fake-indexeddb/auto"
import type {
  EventFormValues,
  SeriesAnswer,
  SeriesEdit,
} from "@timecalendar/client-core/events"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { openServer } from "../testing/oneServer"
import { storeContent } from "../testing/seriesContent"
import {
  BASKETS,
  deletion,
  edit,
  rename,
  renameTo,
} from "../testing/seriesElsewhere"

// A field that nobody ever set is absent, and an emptied one is null. The account keeps
// the two apart, so the copy of an event does too.

const NOTE = "Bring water"
const describeAs =
  (description: string) =>
  (opened: EventFormValues): SeriesEdit => ({
    do: "change",
    form: { opened, saved: { ...opened, description }, zone: "Europe/Paris" },
  })

describe("a field that nobody ever set, in an account", () => {
  type Server = ReturnType<typeof openServer>
  type Browser = Awaited<ReturnType<Server["openBrowser"]>>
  let server: Server
  let a: Browser
  let b: Browser
  beforeEach(async () => {
    vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
    server = openServer()
    a = await server.openBrowser()
    b = await server.openBrowser()
    await a.write(storeContent(BASKETS))
    await sync()
  })
  afterEach(() => void vi.useRealTimers())

  const sync = async () => {
    await a.client.syncNow()
    await b.client.syncNow()
    await server.settle([a, b])
  }
  /** What the other browser has of the event with this title. */
  const received = async (title: string) => {
    await sync()
    const all = await b.readFields()
    return all.find(({ fields }) => fields.title === title)?.fields
  }

  it.each<SeriesAnswer>(["this", "following"])(
    "stays so in the copy for %s",
    async (answer) => {
      await edit(a.write, "10-29", rename, answer)
      const copy = await received("Handball")
      expect(copy).toMatchObject({ location: "Gymnase" })
      expect(copy).not.toHaveProperty("description")
      expect(copy).not.toHaveProperty("exam")
    },
  )

  it("is not one that was emptied: that one stays empty in the copy", async () => {
    await edit(a.write, "10-15", describeAs(NOTE), "all")
    await edit(a.write, "10-15", describeAs(""), "all")
    await edit(a.write, "10-29", rename, "this")
    expect(await received("Handball")).toHaveProperty("description", null)
  })

  it("is given by all to a changed date too", async () => {
    await edit(a.write, "10-29", rename, "this")
    await edit(a.write, "10-15", describeAs(NOTE), "all")
    expect(await received("Handball")).toHaveProperty("description", NOTE)
  })

  it("is emptied by the undo of its first text, on the other browser too", async () => {
    await edit(a.write, "10-29", rename, "this")
    const undo = await edit(a.write, "10-29", describeAs(NOTE), "this")
    expect(await received("Handball")).toHaveProperty("description", NOTE)
    await a.write(undo)
    expect(await received("Handball")).toHaveProperty("description", null)
  })

  it("stays so in an event that comes back after its deletion", async () => {
    await edit(a.write, "10-29", renameTo("Match"), "this")
    await sync()
    const undo = await edit(a.write, "10-29", deletion, "this")
    await sync()
    await a.write(undo)
    const again = await received("Match")
    expect(again).toMatchObject({ location: "Gymnase" })
    expect(again).not.toHaveProperty("description")
  })
})
