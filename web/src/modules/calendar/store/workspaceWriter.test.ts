import { beforeEach, describe, expect, it } from "vitest"
import { createMemoryBackend, type WorkspaceBackend } from "./workspaceBackend"
import type { CalendarRow } from "./workspaceRows"
import { undoWork, writeWorkspace, type WorkspaceWork } from "./workspaceWriter"

const calendar: CalendarRow = {
  id: "c1",
  token: "token-one",
  name: "L3",
  color: "#E91E63",
  visible: true,
  position: 0,
}

let backend: WorkspaceBackend
const write = <R>(work: WorkspaceWork<R>) => writeWorkspace(backend, work)
const read = <R>(work: WorkspaceWork<R>) => write(work).then((w) => w.value)
const savedCalendar = () => read((tx) => tx.get("calendars", "c1"))
const savedSubject = () => read((tx) => tx.get("subjects", "algo"))

beforeEach(async () => {
  backend = createMemoryBackend()
  await write((tx) => tx.add("calendars", calendar))
})

describe("writeWorkspace", () => {
  it("keeps edits of two tabs on different fields of one item", async () => {
    await Promise.all([
      write((tx) => tx.set("calendars", "c1", { name: "M1" })),
      write((tx) => tx.set("calendars", "c1", { color: "#3B82F6" })),
    ])
    expect(await savedCalendar()).toEqual({
      ...calendar,
      name: "M1",
      color: "#3B82F6",
    })
  })

  it("saves nothing when the work fails", async () => {
    await expect(
      write(async (tx) => {
        await tx.set("calendars", "c1", { name: "M1" })
        throw new Error("no")
      }),
    ).rejects.toThrow("no")
    expect(await savedCalendar()).toEqual(calendar)
  })

  it("does not bring back an item that another tab removed", async () => {
    await write((tx) => tx.remove("calendars", "c1"))
    const { changes } = await write((tx) =>
      tx.set("calendars", "c1", { name: "M1" }),
    )
    expect(changes).toEqual([])
    expect(await savedCalendar()).toBeUndefined()
  })

  it("never replaces an item whose key is taken", async () => {
    await write((tx) => tx.add("calendars", { ...calendar, name: "Autre" }))
    expect(await savedCalendar()).toEqual(calendar)
  })

  it("keeps every change that one edit makes at the same time", async () => {
    const { changes } = await write(async (tx) => {
      await tx.get("calendars", "c1")
      await Promise.all([
        tx.set("calendars", "c1", { name: "M1" }),
        tx.set("calendars", "c1", { color: "#3B82F6" }),
        tx.add("subjects", { key: "algo", note: "PC" }),
        tx.set("subjects", "algo", { emoji: "💻" }),
        tx.add("subjects", { key: "algo", note: "too late" }),
        // Reads what the calls before it changed.
        tx
          .get("subjects", "algo")
          .then((row) => tx.set("calendars", "c1", { schoolName: row?.note })),
      ])
    })
    const changed = {
      ...calendar,
      name: "M1",
      color: "#3B82F6",
      schoolName: "PC",
    }
    expect(await savedCalendar()).toEqual(changed)
    expect(await savedSubject()).toEqual({
      key: "algo",
      note: "PC",
      emoji: "💻",
    })
    await write(undoWork(changes))
    expect(await savedCalendar()).toEqual({ ...calendar, schoolName: null })
  })
  // What the student typed in the first one is gone with it.
  it("makes a whole item by itself where one was typed in and removed", async () => {
    await write((tx) => tx.add("subjects", { key: "algo", note: "PC" }))
    await write(async (tx) => {
      await tx.set("subjects", "algo", { note: "TD" })
      await tx.remove("subjects", "algo")
      await tx.fill("subjects", { key: "algo", note: "PC", emoji: "💻" })
    })
    expect(await savedSubject()).toEqual({
      key: "algo",
      note: "PC",
      emoji: "💻",
    })
  })
})

describe("a work of several edits", () => {
  const saved = async (work: WorkspaceWork<void>) => {
    const edits: string[][] = []
    const spied: WorkspaceBackend = {
      ...backend,
      transaction: (run) =>
        backend.transaction((tables) =>
          run({
            ...tables,
            save: (writes, all = []) => {
              for (const { writes: own, order } of all)
                edits.push(
                  order.map(
                    ([table, key]) =>
                      `${key} ${JSON.stringify(own.get(table)?.get(key))}`,
                  ),
                )
              return tables.save(writes, all)
            },
          }),
        ),
    }
    await writeWorkspace(spied, work)
    return edits
  }

  it("gives each one its own rows, and saves the last of each", async () => {
    const edits = await saved(async (tx) => {
      await tx.add("subjects", { key: "algo", note: "PC" })
      tx.separate()
      await tx.add("subjects", { key: "maths", note: "Règle" })
      tx.separate()
      await tx.set("subjects", "algo", { note: "Souris" })
    })
    expect(edits).toEqual([
      ['algo {"key":"algo","note":"PC"}'],
      ['maths {"key":"maths","note":"Règle"}'],
      ['algo {"key":"algo","note":"Souris"}'],
    ])
    expect(await savedSubject()).toEqual({ key: "algo", note: "Souris" })
  })

  it("is one edit when nothing separates it", async () => {
    const edits = await saved(async (tx) => {
      await tx.add("subjects", { key: "algo", note: "PC" })
      await tx.set("subjects", "algo", { note: "Souris" })
    })
    expect(edits).toEqual([['algo {"key":"algo","note":"Souris"}']])
  })

  it("leaves out of the undo what is not for it", async () => {
    const { changes } = await write(async (tx) => {
      await tx.withoutUndo.add("subjects", { key: "algo", note: "PC" })
      await tx.set("calendars", "c1", { name: "M1" })
    })
    await write(undoWork(changes))
    expect(await savedSubject()).toEqual({ key: "algo", note: "PC" })
    expect(await savedCalendar()).toEqual(calendar)
  })
})

describe("the timetables of a write", () => {
  const TOKEN = "token-one"
  const row = (syncedAt: string) => ({ token: TOKEN, events: [], syncedAt })
  const saved = () => read((tx) => tx.get("timetables", TOKEN))

  it("are read and written in the order of the calls", async () => {
    await write((tx) => tx.keep("timetables", row("1")))
    const seen = await read((tx) =>
      Promise.all([
        tx.get("timetables", TOKEN),
        tx.forget("timetables", TOKEN),
        tx.get("timetables", TOKEN),
        tx.keep("timetables", row("2")),
        tx.get("timetables", TOKEN),
      ]),
    )
    expect(seen).toEqual([row("1"), undefined, undefined, undefined, row("2")])
    expect(await saved()).toEqual(row("2"))
    const [before] = await read((tx) =>
      Promise.all([
        tx.forget("timetables", TOKEN),
        tx.get("timetables", TOKEN),
      ]),
    )
    expect(before).toBeUndefined()
    expect(await saved()).toBeUndefined()
  })
})

describe("undoWork", () => {
  it("takes back one edit and keeps what another tab did since", async () => {
    const { changes } = await write((tx) =>
      tx.set("calendars", "c1", { name: "M1", color: "#3B82F6" }),
    )
    await write((tx) =>
      tx.set("calendars", "c1", { color: "#10B981", visible: false }),
    )
    await write(undoWork(changes))
    expect(await savedCalendar()).toEqual({
      ...calendar,
      color: "#10B981",
      visible: false,
    })
  })

  it("puts a removed item back, unless its place is taken", async () => {
    const { changes } = await write((tx) => tx.remove("calendars", "c1"))
    await write(undoWork(changes))
    expect(await savedCalendar()).toEqual(calendar)
    await write(undoWork(changes))
    expect(await savedCalendar()).toEqual(calendar)
  })

  it("empties a subject that the edit made, field by field", async () => {
    const { changes } = await write((tx) =>
      tx.set(
        "subjects",
        "algo",
        { note: "PC", exam: "forced" },
        { key: "algo" },
      ),
    )
    await write((tx) => tx.set("subjects", "algo", { emoji: "💻" }))
    await write(undoWork(changes))
    expect(await savedSubject()).toEqual({
      key: "algo",
      note: null,
      exam: null,
      emoji: "💻",
    })
  })
})
