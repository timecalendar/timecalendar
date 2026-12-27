import { act } from "@testing-library/react"
import { expect, vi } from "vitest"
import { openServer } from "../../sync/testing/oneServer"
import type { Write } from "../../sync/testing/seriesElsewhere"
import { useWorkspaceStore } from "../store/calendarStore"
import {
  type WorkspaceTransaction,
  writeWorkspace,
} from "../store/workspaceWriter"
import type { WorkspaceBackend } from "../store/workspaceBackend"
import { openTestWorkspace } from "./workspace"

// The workspace on screen, and another place of the same student that changes it: a tab
// of this browser, or a device of the account.

type Places = {
  /** The storage of this page. */
  storage: WorkspaceBackend
  /** An edit of the other place, before the screen hears of it. */
  write: Write
  /** Each place gets what the other one saved. */
  send: () => Promise<void>
}

async function openTabs(): Promise<Places> {
  const backend = await openTestWorkspace()
  return {
    storage: backend,
    write: (work) => writeWorkspace(backend, work),
    send: () => Promise.resolve(),
  }
}

async function openDevices(): Promise<Places> {
  const server = openServer()
  const [here, there] = [await server.openBrowser(), await server.openBrowser()]
  await openTestWorkspace(here.workspace)
  return {
    storage: here.workspace,
    write: there.write,
    send: async () => {
      for (const { client } of [here, there, here]) await client.syncNow()
    },
  }
}

export const OTHER_PLACES = [
  ["without an account", openTabs],
  ["in an account", openDevices],
] as const

const readAll = async (tx: WorkspaceTransaction) => ({
  personalEvents: await tx.all("personalEvents"),
  dateMarks: await tx.all("dateMarks"),
  tasks: await tx.all("tasks"),
})
type Rows = Awaited<ReturnType<typeof readAll>>

const inOrder = ({ personalEvents, dateMarks, tasks }: Rows) =>
  [...personalEvents, ...dateMarks, ...tasks].toSorted((a, b) =>
    a.id.localeCompare(b.id),
  )

export async function openElsewhere(open: () => Promise<Places>) {
  const { storage, write, send } = await open()
  /** Both places have everything, and the screen shows it. */
  const settle = () =>
    act(async () => {
      await send()
      const { value } = await write(readAll)
      await vi.waitFor(() =>
        expect(inOrder(useWorkspaceStore.getState())).toEqual(inOrder(value)),
      )
    })
  /** Each write of this page waits, until one of these functions. */
  const holdWrites = () => {
    const transaction = storage.transaction.bind(storage)
    const waiting: (() => void)[] = []
    const isOneWaiting = () =>
      vi.waitFor(() => expect(waiting).not.toHaveLength(0))
    const slow = vi
      .spyOn(storage, "transaction")
      .mockImplementation(async (work) => {
        await new Promise<void>((resolve) => waiting.push(resolve))
        return transaction(work)
      })
    return {
      /** Writes the first one, until the next one waits. */
      writeOne: () =>
        act(async () => {
          await isOneWaiting()
          waiting.shift()!()
          await isOneWaiting()
        }),
      writeAll: async () => {
        slow.mockRestore()
        waiting.forEach((goOn) => goOn())
        await settle()
      },
    }
  }
  /** The other place writes this after a press here, and before what the press writes. */
  const cutIn = (work: () => Promise<unknown>) => {
    const transaction = storage.transaction.bind(storage)
    const first = vi.spyOn(storage, "transaction")
    first.mockImplementationOnce(async (edit) => {
      first.mockRestore()
      await work()
      await send()
      return transaction(edit)
    })
  }
  return {
    write,
    settle,
    cutIn,
    holdWrites,
    /** The storage of this page takes nothing more, until the function that it gives. */
    slowDown: () => holdWrites().writeAll,
    /** What the other place does, until the screen shows it. */
    elsewhere: async <R>(work: () => Promise<R>): Promise<R> => {
      const result = await work()
      await settle()
      return result
    },
  }
}
