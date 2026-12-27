import "fake-indexeddb/auto"
import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import {
  datesBetween,
  type EventFormValues,
  intlClock,
  seenOf,
} from "@timecalendar/client-core/events"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { openServer } from "../../../sync/testing/oneServer"
import { storeContent } from "../../../sync/testing/seriesContent"
import {
  BASKETS,
  deletion,
  edit,
  linesOf,
  read,
  rename,
  type Write,
} from "../../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../../store/calendarStore"
import { addTask } from "../../store/taskEdits"
import { SeriesPage } from "../../testing/SeriesPage"
import { makeEventData, openTestWorkspace } from "../../testing/workspace"

// Browsers of one student cut the same series on 29 October, each without knowing of the
// other: Handball on Thursday 29, and Swimming on Wednesday 28. "Goggles" is typed on
// Swimming, and its details close before it is saved. It is a text of Swimming alone.

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const SWIMMING = "Mercredi 28 octobre"
const HANDBALL = "Jeudi 29 octobre"

vi.setConfig({ testTimeout: 30_000 })
configure({ asyncUtilTimeout: 4000 })
beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Paris")
  vi.setSystemTime(new Date("2026-10-12T08:00:00Z"))
  // What cannot be saved is reported.
  const reported = vi.spyOn(console, "error").mockReturnValue()
  return () => {
    reported.mockRestore()
    vi.useRealTimers()
    vi.unstubAllEnvs()
  }
})

type Browser = Awaited<ReturnType<ReturnType<typeof openServer>["openBrowser"]>>

const moveByMs = (ms: number) => (opened: EventFormValues) => ({
  do: "change" as const,
  form: {
    opened,
    saved: {
      ...opened,
      startsAt: new Date(opened.startsAt.getTime() + ms),
      endsAt: new Date(opened.endsAt.getTime() + ms),
    },
    zone: "Europe/Paris",
  },
})
const toSwimming = (opened: EventFormValues) => {
  const { form } = moveByMs(-DAY_MS)(opened)
  const saved = { ...form.saved, title: "Swimming" }
  return { do: "change" as const, form: { ...form, saved } }
}

/** The last days of October, when each part has one date. */
const CUT = { from: new Date("2026-10-28"), to: new Date("2026-10-30") }
const addTaskTo = async (write: Write, title: string, text: string) => {
  const dates = datesBetween(await read(write), CUT, intlClock)
  const on = seenOf(dates.find(({ event }) => event.title === title)!)
  const start = on.shownAt.toISOString()
  const target = {
    ...makeEventData({ start, end: start }),
    personalId: on.event,
  }
  await write(addTask(target, text, undefined, on))
}

const field = () => screen.getByRole("textbox", { name: "Nouvelle tâche" })
/** Handball can have no task, and then no field. */
const typed = () =>
  screen.queryByRole<HTMLTextAreaElement>("textbox", { name: "Nouvelle tâche" })
    ?.value ?? ""
const isClosed = () =>
  waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
const open = async (day: string, title: string) => {
  const tiles = within(screen.getByRole("region", { name: day }))
  await userEvent.click(
    tiles.getByRole("button", { name: new RegExp(title, "u") }),
  )
  expect(await screen.findByRole("dialog")).toHaveTextContent(title)
}
const close = async () => {
  await userEvent.click(screen.getByRole("button", { name: "sheet.close" }))
  await isClosed()
}
const typeOnSwimming = async (day = SWIMMING) => {
  renderWithProviders(<SeriesPage day="2026-10-26" />)
  await open(day, "Swimming")
  await userEvent.click(
    await screen.findByRole("button", { name: "Ajouter une tâche" }),
  )
  await userEvent.type(field(), "Goggles")
}
/** The open details closed, and said that the text is not saved. */
const isRefused = async () => {
  await isClosed()
  await waitFor(() =>
    expect(useWorkspaceStore.getState().failure?.reason).toBe("eventChanged"),
  )
  useWorkspaceStore.setState({ failure: null })
}

const openBrowsers = async () => {
  const server = openServer()
  const a = await server.openBrowser()
  const b = await server.openBrowser()
  const syncAll = async (...browsers: Browser[]) => {
    for (const { client } of browsers) await client.syncNow()
    await server.settle(browsers)
  }
  await a.write(storeContent(BASKETS))
  await syncAll(a, b)
  return { server, a, b, syncAll }
}

/** Handball is the first series itself, whose earlier dates are gone. */
const makeFirstHandball = async (write: Write) => {
  await edit(write, "10-15", deletion, "this")
  await edit(write, "10-22", deletion, "this")
  await edit(
    write,
    "10-29",
    (opened) => ({
      do: "change",
      form: {
        opened,
        saved: { ...opened, title: "Handball" },
        zone: "Europe/Paris",
      },
      repeat: { every: 2, unit: "week" },
    }),
    "all",
  )
}
const openWithFirstSeries = async () => {
  const { a, b, syncAll } = await openBrowsers()
  await makeFirstHandball(a.write)
  await edit(b.write, "10-29", toSwimming, "following")
  await syncAll(a, b)
  await openTestWorkspace(a.workspace)
  await typeOnSwimming()
  await addTaskTo(b.write, "Swimming", "Towel")
  await act(() => syncAll(a, b))
  await isRefused()
  return b.write
}

/** Handball was deleted, and comes back with the task that a third browser gave it. */
const openWithLateTask = async () => {
  const { server, a, b, syncAll } = await openBrowsers()
  const c = await server.openBrowser()
  await edit(a.write, "10-29", rename, "following")
  // The third one knows Handball only, and nobody has its task yet.
  await syncAll(a, c)
  await addTaskTo(c.write, "Handball", "Shoes")
  await edit(b.write, "10-29", toSwimming, "following")
  await syncAll(a, b)
  await openTestWorkspace(a.workspace)
  await typeOnSwimming()
  await edit(b.write, "10-29", deletion, "all")
  await addTaskTo(b.write, "Swimming", "Towel")
  await act(() => syncAll(a, b))
  await isRefused()
  await act(async () => {
    await c.client.syncNow()
    await syncAll(a, b, c)
  })
  return b.write
}

describe.each([
  ["the first series", openWithFirstSeries, "10-29 Handball"],
  ["a date that comes back", openWithLateTask, "10-29 Handball Shoes"],
])("a text of Swimming, when Handball is %s", (_name, start, handball) => {
  const isOnSwimmingOnly = async () => {
    await open(SWIMMING, "Swimming")
    expect(typed()).toBe("Goggles")
    await close()
    await open(HANDBALL, "Handball")
    expect(typed()).toBe("")
    await close()
  }

  it("is there alone, in both orders", async () => {
    const write = await start()
    await open(HANDBALL, "Handball")
    expect(typed()).toBe("")
    await close()
    await isOnSwimmingOnly()
    await isOnSwimmingOnly()
    const lines = linesOf(await read(write))
    expect(lines).toContain(handball)
    expect(lines).toContain("10-28 Swimming Towel")
  })

  it.each([
    { what: "typed and saved", keys: "Ball{Enter}" },
    { what: "typed and emptied", keys: "B{Backspace}" },
  ])("stays when another one is $what on Handball", async ({ keys }) => {
    await start()
    await open(HANDBALL, "Handball")
    const add = screen.queryByRole("button", { name: "Ajouter une tâche" })
    if (add) await userEvent.click(add)
    await userEvent.type(field(), keys)
    await waitFor(() => expect(typed()).toBe(""))
    await close()
    await isOnSwimmingOnly()
  })
})

describe("a text of Swimming, which starts at another time since", () => {
  const start = async () => {
    const { a, b, syncAll } = await openBrowsers()
    await edit(a.write, "10-29", rename, "following")
    await edit(b.write, "10-29", toSwimming, "following")
    await syncAll(a, b)
    await openTestWorkspace(a.workspace)
    await typeOnSwimming()
    await edit(b.write, "10-29", deletion, "all")
    await addTaskTo(b.write, "Swimming", "Towel")
    await act(() => syncAll(a, b))
    await isRefused()
    const elsewhere = async (work: () => Promise<unknown>) => {
      await work()
      await act(() => syncAll(a, b))
    }
    return { write: b.write, elsewhere }
  }
  const look = async () => {
    await open(SWIMMING, "Swimming")
    expect(typed()).toBe("Goggles")
    await close()
  }

  it.each([
    { isSeen: false, by: "an hour", ms: HOUR_MS, day: SWIMMING },
    { isSeen: true, by: "an hour", ms: HOUR_MS, day: SWIMMING },
    { isSeen: false, by: "a day", ms: DAY_MS, day: HANDBALL },
    { isSeen: true, by: "a day", ms: DAY_MS, day: HANDBALL },
  ])(
    "is not in its field, moved by $by (opened before: $isSeen)",
    async ({ isSeen, ms, day }) => {
      const { write, elsewhere } = await start()
      if (isSeen) await look()
      await elsewhere(() => edit(write, "10-28", moveByMs(ms), "this"))
      await open(day, "Swimming")
      expect(typed()).toBe("")
      expect(linesOf(await read(write)).join()).not.toContain("Goggles")
    },
  )

  it("can still be submitted when it moves while it is open", async () => {
    const { write, elsewhere } = await start()
    await open(SWIMMING, "Swimming")
    await elsewhere(() => edit(write, "10-28", moveByMs(HOUR_MS), "this"))
    await waitFor(() =>
      expect(screen.getByRole("dialog")).toHaveTextContent("19:30"),
    )
    expect(typed()).toBe("Goggles")
    await userEvent.type(field(), "{Enter}")
    await waitFor(() =>
      expect(useWorkspaceStore.getState().tasks).toHaveLength(2),
    )
    expect(typed()).toBe("")
    await elsewhere(() => Promise.resolve())
    const { tasks } = await read(write)
    expect(tasks.map(({ text }) => text).toSorted()).toEqual([
      "Goggles",
      "Towel",
    ])
    expect(new Set(tasks.map(({ owner }) => JSON.stringify(owner))).size).toBe(
      1,
    )
  })
})

describe("a text of Swimming, when Handball starts at the same time", () => {
  const start = async (hasShoes: boolean) => {
    const { a, b, syncAll } = await openBrowsers()
    await makeFirstHandball(a.write)
    await edit(
      b.write,
      "10-29",
      (opened) => ({
        do: "change",
        form: {
          opened,
          saved: { ...opened, title: "Swimming" },
          zone: "Europe/Paris",
        },
      }),
      "following",
    )
    await syncAll(a, b)
    await openTestWorkspace(a.workspace)
    await typeOnSwimming(HANDBALL)
    await addTaskTo(b.write, "Swimming", "Towel")
    if (hasShoes) await addTaskTo(b.write, "Handball", "Shoes")
    await act(() => syncAll(a, b))
    await isRefused()
    const settle = () => act(() => syncAll(a, b))
    return { write: b.write, settle }
  }
  const typeOnHandball = async (keys: string) => {
    const add = screen.queryByRole("button", { name: "Ajouter une tâche" })
    if (add) await userEvent.click(add)
    await userEvent.type(field(), keys)
  }

  // Each part has a date of its own there, with the task that it got.
  it.each([
    { what: "looked at", shoes: "elsewhere", keys: "", saved: "Shoes" },
    { what: "typed on", shoes: "elsewhere", keys: "!", saved: "! Shoes" },
    {
      what: "typed on and emptied",
      shoes: "elsewhere",
      keys: "!{Backspace}",
      saved: "Shoes",
    },
    { what: "submitted", shoes: "elsewhere", keys: "{Enter}", saved: "Shoes" },
    { what: "looked at", shoes: "nowhere", keys: "", saved: "" },
    { what: "looked at", shoes: "here", keys: "", saved: "Shoes" },
    { what: "typed on", shoes: "here", keys: "!", saved: "! Shoes" },
    {
      what: "typed on and emptied",
      shoes: "here",
      keys: "!{Backspace}",
      saved: "Shoes",
    },
  ])(
    "stays there when Handball, with a task added $shoes, is $what",
    async ({ shoes, keys, saved }) => {
      const { write, settle } = await start(shoes === "elsewhere")
      if (shoes === "here") {
        await open(HANDBALL, "Handball")
        await typeOnHandball("Shoes{Enter}")
        await waitFor(() =>
          expect(useWorkspaceStore.getState().tasks).toHaveLength(2),
        )
        await close()
      }
      await open(HANDBALL, "Handball")
      const shown = typed()
      if (keys !== "") await typeOnHandball(keys)
      await close()
      // What closing saves is written before it is sent.
      const saves = ["Towel", ...saved.split(" ")].filter(Boolean)
      await waitFor(() =>
        expect(useWorkspaceStore.getState().tasks).toHaveLength(saves.length),
      )
      await settle()
      await open(HANDBALL, "Swimming")
      expect({ onHandball: shown, onSwimming: typed() }).toEqual({
        onHandball: "",
        onSwimming: "Goggles",
      })
      const lines = linesOf(await read(write))
      // The rows come in the order of their ids.
      const handball = lines.find((line) => line.startsWith("10-29 Handball"))
      expect(handball?.split(" ").slice(2).toSorted().join(" ")).toBe(saved)
      expect(lines).toContain("10-29 Swimming Towel")
    },
  )
})
