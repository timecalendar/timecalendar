import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DATABASE_NAME } from "../../calendar/store/localDatabase"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import {
  emptyBrowser,
  openTab,
  removeCookie,
  signInBrowser,
  type Step,
  type Tab,
  wakeTabs,
} from "../testing/tabs"

// Pages of one browser. None hears of another unless the test says so.

const databases = async () =>
  (await indexedDB.databases()).map(({ name }) => name!)
const queueOf = async (tab: Tab) => (await tab.storage().read([])).queue

let first: Tab
let second: Tab
const opened: Tab[] = []
const open = async () => {
  const tab = await openTab()
  opened.push(tab)
  return tab
}
/** Stops a page before a step of its own, until `wake`. */
const sleepAt = (tab: Tab, when: (step: Step, name: string) => boolean) => {
  const asleep = Promise.withResolvers<void>()
  const { promise, resolve } = Promise.withResolvers<void>()
  tab.onStep((step, name) => {
    if (!when(step, name)) return
    tab.onStep(null)
    asleep.resolve()
    return promise
  })
  return { asleep: asleep.promise, wake: resolve }
}

beforeEach(async () => {
  installBrowserLocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  first = await open()
  await first.addCalendar("one", "L3")
  await first.note("Algo", "Before")
  second = await open()
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  for (const tab of opened.splice(0)) await tab.close()
  await emptyBrowser()
})

describe("two pages that sign in at once", () => {
  it("open one account, with one id, which a sign-out erases whole", async () => {
    signInBrowser("A")
    await Promise.all([first.reload(), second.reload()])
    const { id } = first.account()!
    expect(second.account()!.id).toBe(id)
    await vi.waitFor(async () =>
      expect((await databases()).toSorted()).toEqual([id, DATABASE_NAME]),
    )
    await first.join()
    await first.note("Algo", "From the first")
    expect(await second.notes()).toEqual(["From the first"])
    await second.signOut()
    await vi.waitFor(async () =>
      expect(await databases()).toEqual([DATABASE_NAME]),
    )
    expect(await readBrowserStorage()).not.toMatch(/From the first|Before|L3/)
  })
})

describe("a page that did not hear of the sign-in", () => {
  it("saves nothing more, and shows the account once it is loaded", async () => {
    await first.signIn("A")
    await first.join()
    await second.focus()
    await vi.waitFor(() => expect(second.workspace().outdated).toBe(true))
    expect(await second.note("Maths", "Meanwhile")).toBeNull()
    expect(second.workspace().failure).toEqual({ reason: "outdated" })
    expect([second.account(), await second.notes()]).toEqual([null, ["Before"]])
    await second.reload()
    expect(second.student()).toBe("A")
    expect(await queueOf(second)).toEqual([])
  })

  it("loses no edit that it confirmed while the sign-in ran", async () => {
    const [, ...edits] = await Promise.all([
      first.signIn("A"),
      ...["1", "2", "3", "4", "5", "6"].map((text) =>
        second.note(`Subject ${text}`, text),
      ),
    ])
    const saved = edits.flatMap((edit, i) => (edit ? [String(i + 1)] : []))
    expect(await first.notes()).toEqual([...saved, "Before"])
    await first.signOut()
    await first.press()
    expect(await first.notes()).toEqual([...saved, "Before"])
  })
})

describe("a page that sleeps in the middle of a sign-in", () => {
  const isFilled = (step: Step, name: string) => {
    if (name !== DATABASE_NAME && step === "save") seen = true
    return seen && step === "transaction" && name === DATABASE_NAME
  }
  let seen = false
  beforeEach(() => {
    seen = false
  })

  it("does not open its account once another one is there", async () => {
    signInBrowser("A")
    const sleep = sleepAt(first, isFilled)
    const slow = first.reload()
    await sleep.asleep
    await second.signIn("B")
    await second.join()
    await second.note("Maths", "Of B")
    sleep.wake()
    await slow
    expect(first.student()).toBe("B")
    expect(first.account()!.id).toBe(second.account()!.id)
    expect(await queueOf(second)).toHaveLength(1)
    await vi.waitFor(async () => expect(await databases()).toHaveLength(2))
  })

  it("takes the edits made meanwhile with it", async () => {
    signInBrowser("A")
    const sleep = sleepAt(first, isFilled)
    const slow = first.reload()
    await sleep.asleep
    expect(await second.note("Maths", "Meanwhile")).not.toBeNull()
    sleep.wake()
    await slow
    expect(await first.notes()).toEqual(["Before", "Meanwhile"])
  })
})

describe("the account of a page that signs out", () => {
  beforeEach(async () => {
    await first.signIn("A")
    await first.join()
    await second.reload()
    expect(await second.notes()).toEqual(["Before"])
  })

  it("saves nothing more in another page, which empties when it wakes", async () => {
    await first.signOut()
    expect(await second.note("Algo", "Late")).toBeNull()
    wakeTabs()
    await vi.waitFor(() =>
      expect(second.state()).toMatchObject({
        account: null,
        left: { because: "signedOut", lost: 0, isCleaned: true },
      }),
    )
    expect(await second.notes()).toEqual([])
    expect(await readBrowserStorage()).not.toMatch(/Late|Before/)
  })

  it("is not ended while an edit is saved after the warning", async () => {
    const { revision } = await first.storage().read([])
    await second.note("Algo", "After the warning")
    const erase = {
      do: "erase",
      parts: ["records", "queue", "memory", "download", "offers", "setAside"],
    } as const
    expect(await first.storage().apply([erase], revision)).toBe("stale")
    expect(await first.notes()).toEqual(["After the warning"])
  })

  it("is not brought back by a page that slept in a sign-out", async () => {
    let isErased = false
    const sleep = sleepAt(first, (step) => {
      isErased ||= step === "save"
      return isErased && step === "open"
    })
    const slow = first.signOut()
    await sleep.asleep
    // Another page finishes, and the student starts again.
    await second.reload()
    expect(second.account()).toBeNull()
    await second.note("Algo", "Of this browser")
    await second.signIn("A")
    await second.join()
    await second.note("Algo", "Again")
    sleep.wake()
    await slow
    expect(await second.notes()).toEqual(["Again"])
    expect(await queueOf(second)).toHaveLength(1)
  })
})

describe("pages that keep nothing of the account", () => {
  beforeEach(async () => {
    await first.signIn("A", false)
    await second.signIn("A", false)
    await first.join()
    await second.join()
  })

  it("know of each other, and a sign-out empties them all", async () => {
    expect(first.account()!.id).not.toBe(second.account()!.id)
    expect((await first.account()!.readRest()).hasOtherTabs).toBe(true)
    await second.note("Algo", "One")
    await second.note("Maths", "Two")
    await first.signOut()
    await vi.waitFor(() =>
      expect(second.state()).toMatchObject({
        account: null,
        left: { because: "signedOut", lost: 2 },
      }),
    )
    expect(await second.notes()).toEqual([])
  })

  it("are not counted once they are closed", async () => {
    await second.close()
    await vi.waitFor(async () =>
      expect((await first.account()!.readRest()).hasOtherTabs).toBe(false),
    )
  })

  it.each([true, false])(
    "are over when somebody else signs in, box ticked: %s",
    async (keep) => {
      await second.note("Algo", "Of A")
      const third = await open()
      await third.signIn("B", keep)
      for (const tab of [first, second]) {
        await vi.waitFor(() =>
          expect(tab.state().left?.because).toBe("otherAccount"),
        )
        expect(await tab.notes()).toEqual([])
      }
      expect(second.state().left).toMatchObject({ lost: 1 })
      expect(third.student()).toBe("B")
      const { hasOtherTabs } = await third.account()!.readRest()
      expect(hasOtherTabs).toBe(false)
    },
  )

  it("leave alone the account of a later sign-in", async () => {
    const asleep = Promise.withResolvers<void>()
    const { promise, resolve: wake } = Promise.withResolvers<void>()
    const leaving = first.signOut(() => {
      asleep.resolve()
      return promise
    })
    await asleep.promise
    await second.signIn("A")
    await second.join()
    await second.note("Algo", "Of the later one")
    wake()
    await leaving
    await second.reload()
    expect(await second.notes()).toContain("Of the later one")
  })

  it("are empty when they wake after a sign-out that they missed", async () => {
    await second.note("Algo", "Asleep")
    removeCookie()
    wakeTabs()
    await vi.waitFor(() =>
      expect(second.state().left).toMatchObject({
        because: "signedOut",
        lost: 1,
      }),
    )
    expect(await second.notes()).toEqual([])
  })
})

describe("a page that keeps nothing, next to one of the same student that does", () => {
  beforeEach(async () => {
    await first.signIn("A", false)
    await first.join()
    await first.note("Maths", "In memory")
    await second.signIn("A")
    expect(first.account()!.storage.keeps).toBe("nothing")
    expect(second.account()!.storage.keeps).toBe("device")
  })

  it("sends its own edits, and stays as it is", async () => {
    await second.join()
    const { id } = first.account()!
    wakeTabs()
    expect(await first.notes()).toEqual(["In memory"])
    const sent: unknown[] = []
    await first.send((notes) => {
      sent.push(...notes)
      return Promise.resolve("accepted")
    })
    expect(sent).toEqual(["In memory"])
    wakeTabs()
    expect(await first.notes()).toEqual(["In memory"])
    expect(first.account()!.id).toBe(id)
    await first.reload()
    expect(first.account()!.id).toBe(second.account()!.id)
  })

  it("signs both out, and gives back what was never added", async () => {
    expect(await first.account()!.readRest()).toMatchObject({
      unsent: 0,
      hasOtherTabs: false,
    })
    await first.signOut()
    await first.press()
    expect(await first.notes()).toEqual(["Before"])
    wakeTabs()
    await vi.waitFor(() =>
      expect(second.state().left?.because).toBe("signedOut"),
    )
  })

  it("signs both out, and gives back nothing that was added", async () => {
    await second.join()
    await first.signOut()
    await first.press()
    expect(await first.notes()).toEqual([])
    expect(await readBrowserStorage()).not.toMatch(/Before|L3/)
  })

  it("does not say that all is erased when it cannot read the other one", async () => {
    await second.join()
    first.onStep((step) =>
      step === "open" ? Promise.reject(new Error("Not opened")) : undefined,
    )
    await first.signOut()
    expect(first.state().left).toMatchObject({ isCleaned: false })
    first.onStep(null)
    await first.cleanLeft()
    expect(first.state().left).toMatchObject({ isCleaned: true })
    expect(await readBrowserStorage()).not.toMatch(/Before|L3/)
  })
})

describe("two pages that send", () => {
  beforeEach(async () => {
    await first.signIn("A")
    await first.join()
    await second.reload()
    await first.note("Algo", "Once")
  })
  const accept = (sent: unknown[]) => async (notes: unknown[]) => {
    sent.push(...notes)
    await new Promise((resolve) => setTimeout(resolve, 10))
    return "accepted" as const
  }

  it("send each edit once", async () => {
    const sent: unknown[] = []
    await Promise.all([first.send(accept(sent)), second.send(accept(sent))])
    expect(sent).toEqual(["Once"])
  })

  it("send nothing while the browser refuses the lock", async () => {
    const sent: unknown[] = []
    vi.spyOn(navigator.locks, "request").mockRejectedValue(
      new DOMException("refused", "InvalidStateError"),
    )
    await expect(first.send(accept(sent))).rejects.toThrow("refused")
    expect(sent).toEqual([])
    expect(await queueOf(first)).toHaveLength(1)
  })
})

describe("a browser without Web Locks", () => {
  it("opens no account, and keeps its calendar as before", async () => {
    vi.stubGlobal("navigator", { userAgent: navigator.userAgent })
    const before = await readBrowserStorage()
    expect(first.canOpenAccount()).toBe(false)
    const readStored = async () =>
      (await readBrowserStorage()).replace(document.cookie, "")
    for (const keep of [true, false]) {
      await first.signIn("A", keep)
      expect(first.state().account).toBeNull()
      expect(await first.notes()).toEqual(["Before"])
    }
    expect(await readStored()).toBe(before)
    expect(await first.note("Algo", "After")).not.toBeNull()
  })
})
