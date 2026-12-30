import "fake-indexeddb/auto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { compare } from "@timecalendar/client-core/sync/comparison"
import {
  DATABASE_NAME,
  openLocalDatabase,
} from "../../calendar/store/localDatabase"
import { readBrowserStorage } from "../testing/browserStorage"
import { installBrowserLocks } from "../testing/browserLocks"
import { JOINED } from "../testing/memory"
import {
  emptyBrowser,
  engineOf,
  openTab,
  personOf,
  removeCookie,
  server,
  signInBrowser,
  sleepAt,
  type Step,
  type Tab,
  tellTabs,
  wakeTabs,
} from "../testing/tabs"
import { hasAccountSignal, readSignedIn } from "./accountMarker"
import { DELETION_CHANNEL, type DeletionNews } from "./deletionNews"
import { endKept, findKeptForOpen, finish, readKept } from "./keptAccount"

// What leaves with a student: only what they agreed to, or what the page says.

const DAY = 24 * 3_600_000
const opened: Tab[] = []
const open = async () => {
  const tab = await openTab()
  opened.push(tab)
  return tab
}
const openJoined = async (keep = true) => {
  const tab = await open()
  await tab.signIn("A", keep)
  await tab.join()
  return tab
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 25))
const passTime = (ms: number) =>
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms })
const isLocal = (step: Step, name: string) =>
  step === "open" && name === DATABASE_NAME
const isAccount = (step: Step, name: string) =>
  step === "open" && name !== DATABASE_NAME
/** The browser refuses a step of this page, once or until `onStep(null)`. */
const refuse = (
  tab: Tab,
  when: (step: Step, name: string) => boolean,
  isOnce = false,
) => {
  let isDone = false
  tab.onStep((step, name) => {
    if (isDone || !when(step, name)) return
    isDone = isOnce
    throw new Error("Refused")
  })
}
const refuseCookies = (act = () => {}) =>
  vi.spyOn(Document.prototype, "cookie", "set").mockImplementation(act)
const throwBlocked = () => {
  throw new DOMException("Blocked", "SecurityError")
}
const revisionOf = async (tab: Tab) => (await tab.storage().read([])).revision
/** What the screens do, up to the last write of the engine. */
const eraseAsAgreed = async (tab: Tab) => {
  const { readRest, endRest } = tab.account()!
  expect(await endRest(await readRest())).toBeNull()
  const engine = engineOf(tab)
  await engine.start()
  const revision = await revisionOf(tab)
  expect(await engine.signOut("remove", revision)).toEqual({ step: "done" })
}
type Engine = ReturnType<typeof engineOf>
const identityOf = (student: string) =>
  ({
    person: personOf(student),
    method: "email",
    address: null,
  }) as unknown as Parameters<Engine["beginJoin"]>[0]
/** An engine whose student has no account on our server yet. */
const engineBeforeJoining = (tab: Tab, student: string) =>
  engineOf(tab, {
    compare,
    network: {
      readAccount: () =>
        Promise.resolve({
          status: "ok",
          answer: { status: "none", person: personOf(student) },
        }),
    },
  } as unknown as Parameters<typeof engineOf>[1])
const none = () => Promise.resolve()

beforeEach(() => {
  installBrowserLocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  for (const tab of opened.splice(0)) {
    tab.onStep(null)
    await tab.close()
  }
  await emptyBrowser()
})

it("erases the calendar that was added, though a page saw the account before it was joined", async () => {
  const [tab, late] = [await open(), await open()]
  await tab.note("Algo", "Before")
  await tab.signIn("A")
  removeCookie()
  let read = 0
  const { asleep, wake } = sleepAt(
    late,
    (step, name) =>
      step === "transaction" && name !== DATABASE_NAME && (read += 1) === 2,
  )
  const slow = late.reload()
  await asleep
  await tab.join()
  await tab.signOut(() => refuse(tab, isLocal))
  expect(tab.state().left?.isCleaned).toBe(false)
  wake()
  await slow
  expect(late.workspace().status).toBe("ready")
  expect(await late.notes()).toEqual([])
})

const reported = () =>
  vi
    .mocked(console.error)
    .mock.calls.map(([text]) => String(text))
    .filter((text) => text.includes("check account"))

describe("a look at the account that ends too late", () => {
  const refuseLook = async (isEnded: boolean) => {
    const tab = await openJoined()
    const { asleep, wake } = sleepAt(tab, isLocal)
    const looking = tab.focus()
    await asleep
    if (isEnded) await tab.signOut()
    refuse(tab, () => true)
    wake()
    await looking
    tab.onStep(null)
  }

  it("is no error of a page that signed out meanwhile", async () => {
    await refuseLook(true)
    expect(reported()).toEqual([])
  })

  it("is one while the page still shows the account", async () => {
    await refuseLook(false)
    expect(reported()).toHaveLength(1)
  })
})

describe("the cookie of a sign-out", () => {
  it.each([
    ["says nothing", () => {}],
    ["throws", throwBlocked],
  ])(
    "stays when the browser %s: the page says so, and tries again",
    async (_, act) => {
      const [tab, other] = [await openJoined(false), await open()]
      await other.join()
      await other.note("Algo", "Still here")
      const write = refuseCookies(act)
      await tab.signOut()
      expect(tab.state()).toMatchObject({
        account: null,
        left: { because: "signedOut", isCleaned: false },
      })
      await tab.cleanLeft()
      expect(tab.state().left?.isCleaned).toBe(false)
      write.mockRestore()
      await tab.cleanLeft()
      expect(tab.state().left?.isCleaned).toBe(true)
      expect([readSignedIn(), server.session]).toEqual([null, null])
      await vi.waitFor(() => expect(other.state().left?.lost).toBe(1))
    },
  )

  it("goes at the second try when the first one was ignored", async () => {
    const [tab, other] = [await openJoined(false), await open()]
    vi.spyOn(Document.prototype, "cookie", "set").mockImplementationOnce(
      () => {},
    )
    await tab.signOut()
    expect(readSignedIn()).toBeNull()
    await vi.waitFor(() =>
      expect(other.state().left?.because).toBe("signedOut"),
    )
  })

  it("is said to stay after 12 hours too", async () => {
    const tab = await openJoined(false)
    const write = refuseCookies()
    passTime(DAY / 2)
    wakeTabs()
    await vi.waitFor(() =>
      expect(tab.state().left).toMatchObject({
        because: "sessionOver",
        isCleaned: false,
      }),
    )
    write.mockRestore()
    await tab.cleanLeft()
    expect(tab.state().left?.isCleaned).toBe(true)
    expect(readSignedIn()).toBeNull()
  })

  it.each([true, false])(
    "is gone when the page closes after the last write of the engine, box ticked: %s",
    async (keep) => {
      const tab = await openJoined(keep)
      await eraseAsAgreed(tab)
      expect(readSignedIn()).toBeNull()
      await tab.close()
      const next = await open()
      expect(next.state()).toMatchObject({ account: null, question: null })
      expect(next.workspace().status).toBe("ready")
    },
  )
})

describe("the calendar of before, put back", () => {
  const joinWithCopy = async (tab: Tab, savedAt = new Date().toISOString()) => {
    await tab.note("Algo", "Private before")
    await tab.signIn("A")
    await tab.apply(
      { do: "setAside", savedAt },
      { do: "remember", memory: JOINED },
    )
    const engine = engineOf(tab)
    await engine.start()
    return async () => {
      const { readRest, endRest } = tab.account()!
      expect(await endRest(await readRest())).toBeNull()
      const revision = await revisionOf(tab)
      expect(await engine.putBack(revision)).toEqual({ step: "done" })
    }
  }

  it.each([
    [29, ["Private before"]],
    [31, []],
  ])(
    "by a page that closed there, is for the next student after %s days: %s",
    async (days, notes) => {
      const tab = await open()
      const putBack = await joinWithCopy(tab)
      await putBack()
      await tab.close()
      passTime(days * DAY)
      signInBrowser("B")
      const next = await open()
      expect(next.student()).toBe("B")
      expect(await next.notes()).toEqual(notes)
    },
  )

  it("has the date of the answer until it is back, and is no older copy then", async () => {
    const tab = await open()
    const savedAt = new Date().toISOString()
    const putBack = await joinWithCopy(tab, savedAt)
    passTime(10 * DAY)
    await tab.note("Algo", "Private in the account")
    expect((await tab.storage().read([])).setAside).toEqual({ savedAt })
    await putBack()
    await tab.close()
    signInBrowser("B")
    const next = await open()
    const engine = engineBeforeJoining(next, "B")
    await engine.start()
    expect(await engine.beginJoin(identityOf("B"))).toMatchObject({
      step: "ask",
      sheet: { onDevice: { subjects: 1 }, replaces: null },
    })
  })

  it("is erased by a page that slept for 31 days", async () => {
    const tab = await open()
    const putBack = await joinWithCopy(tab)
    passTime(31 * DAY)
    wakeTabs()
    await tab.focus()
    await putBack()
    await tab.account()!.leave(none)
    expect(await readBrowserStorage()).not.toContain("Private before")
    await tab.close()
    signInBrowser("B")
    const next = await open()
    expect([next.student(), await next.notes()]).toEqual(["B", []])
  })
})

describe("a browser that is full when the copy of the account comes back", () => {
  /** Only what a page writes in the browser's own database is refused. */
  const fill = (tab: Tab) =>
    tab.onStep((step, name) => {
      if (step === "save" && name === DATABASE_NAME)
        throw new DOMException("full", "QuotaExceededError")
    })
  /** The student asked for the copy, and the page closed before it was back. */
  const openWithCopy = async () => {
    const tab = await openJoined()
    await tab.addCalendar("token-a", "Mine")
    await tab.note("Algo", "In the copy")
    const savedAt = new Date().toISOString()
    await tab.apply({ do: "setAside", savedAt })
    const engine = engineOf(tab)
    await engine.start()
    const { readRest, endRest } = tab.account()!
    expect(await endRest(await readRest())).toBeNull()
    const step = await engine.putBack(await revisionOf(tab))
    expect(step).toEqual({ step: "done" })
    return tab
  }

  it("opens a page that says so, loses nothing, and tries again", async () => {
    const tab = await openWithCopy()
    fill(tab)
    await tab.reload()
    const unfinished = { because: "signedOut", isCleaned: false, isFull: true }
    expect(tab.state().left).toMatchObject(unfinished)
    expect(await readBrowserStorage()).toContain("In the copy")
    await tab.cleanLeft()
    expect(tab.state().left).toMatchObject(unfinished)
    tab.onStep(null)
    await tab.cleanLeft()
    expect(tab.state().left).toMatchObject({ isCleaned: true, hasBefore: true })
    await tab.reload()
    expect(tab.student()).toBeNull()
    expect(await tab.notes()).toEqual(["In the copy"])
    expect(tab.calendars()).toEqual(["Mine"])
  })

  it("does not say to the next student that they are signed out", async () => {
    const tab = await openWithCopy()
    fill(tab)
    signInBrowser("B")
    await tab.reload()
    const other = { because: "otherAccount", isCleaned: false, isFull: true }
    expect(tab.state().left).toMatchObject(other)
    tab.onStep(null)
    await tab.cleanLeft()
    expect(tab.state().left).toMatchObject({
      because: "otherAccount",
      isCleaned: true,
      isFull: false,
    })
    await tab.reload()
    expect(tab.student()).toBe("B")
  })
})

describe("the account kept here, next to a page of the same student", () => {
  /** One page keeps nothing, the other one keeps the account. */
  const openBoth = async () => {
    const [inMemory, kept] = [await openJoined(false), await open()]
    await kept.signIn("A")
    await kept.join()
    return [inMemory, kept] as const
  }

  it("is asked about again when it cannot be read at the moment of the answer", async () => {
    const inMemory = await openJoined(false)
    // Another page in memory: the question already says "other tabs".
    await open()
    const kept = await open()
    await kept.signIn("A")
    await kept.join()
    const { readRest, endRest } = inMemory.account()!
    const shown = await readRest()
    expect(shown).toMatchObject({ unsent: 0, hasOtherTabs: true })
    await kept.note("Algo", "Of a closed page")
    await kept.close()
    refuse(inMemory, isAccount, true)
    const unknown = await endRest(shown)
    expect(unknown).toMatchObject({ unsent: 0, hasOtherTabs: true })
    const now = await endRest(unknown!)
    expect(now).toMatchObject({ unsent: 1 })
    expect(await readBrowserStorage()).toContain("Of a closed page")
    expect(await endRest(now!)).toBeNull()
  })

  it("keeps the edits that no question told of, also when the page tries again", async () => {
    const [inMemory, kept] = await openBoth()
    refuse(inMemory, isLocal)
    expect(await inMemory.signOut()).toEqual({
      confirmed: 0,
      hasOtherTabs: true,
    })
    expect(inMemory.state().left?.isCleaned).toBe(false)
    inMemory.onStep(null)
    await kept.focus()
    await kept.note("Algo", "Typed since")
    // It reads them at last, and says once more that it did not finish.
    await inMemory.cleanLeft()
    expect(inMemory.state().left).toMatchObject({ lost: 0, isCleaned: false })
    await inMemory.cleanLeft()
    expect(inMemory.state().left).toMatchObject({ lost: 0, isCleaned: true })
    await kept.focus()
    expect(kept.state().left).toBeNull()
    expect(await kept.waiting()).toEqual(["Typed since"])
    // The page that loads next shows them, and asks.
    await inMemory.press()
    expect(await inMemory.notes()).toEqual(["Typed since"])
    expect(await inMemory.signOut()).toMatchObject({ confirmed: 1 })
    expect(await readBrowserStorage()).not.toContain("Typed since")
  })

  it("is left alone when it came after the answer that there was none", async () => {
    const [inMemory, kept] = [await openJoined(false), await open()]
    let isCopied = false
    const { asleep, wake } = sleepAt(kept, (step, name) => {
      if (step === "save" && name !== DATABASE_NAME) isCopied = true
      return isCopied && step === "transaction" && name === DATABASE_NAME
    })
    const signingIn = kept.signIn("A")
    await asleep
    const { readRest, endRest, leave } = inMemory.account()!
    const shown = await readRest()
    expect(shown).toMatchObject({
      unsent: 0,
      hasOtherTabs: false,
      theirs: null,
    })
    expect(await endRest(shown)).toBeNull()
    wake()
    await signingIn
    await kept.join()
    await kept.note("Algo", "After the answer")
    await engineOf(inMemory).signOut("remove", await revisionOf(inMemory))
    await leave(none)
    await kept.focus()
    expect(inMemory.state().left).toMatchObject({ lost: 0, isCleaned: true })
    expect(kept.state().left).toBeNull()
    expect(await kept.waiting()).toEqual(["After the answer"])
  })

  it("is signed out with its edits by a page that slept for 12 hours after the answer", async () => {
    const [inMemory, kept] = [await openJoined(false), await openJoined()]
    await kept.note("Algo", "Kept")
    const { readRest, endRest, leave } = inMemory.account()!
    const shown = await readRest()
    const { asleep, wake } = sleepAt(inMemory, isLocal)
    const answering = endRest(shown)
    await asleep
    passTime(DAY / 2)
    wake()
    expect(await answering).toBeNull()
    await leave(none)
    expect(inMemory.state().left).toMatchObject({
      because: "signedOut",
      isCleaned: true,
    })
    expect(readSignedIn()).toBeNull()
    await kept.focus()
    expect(await kept.waiting()).toEqual(["Kept"])
  })

  it("is left alone by a sign-in that is cancelled", async () => {
    const inMemory = await open()
    await inMemory.signIn("A", false)
    const engine = engineBeforeJoining(inMemory, "A")
    await engine.start()
    const asked = await engine.beginJoin(identityOf("A"))
    expect(asked.step).toBe("ask")
    const kept = await open()
    await kept.signIn("A")
    await kept.join()
    await kept.note("Algo", "Kept in another page")
    await inMemory.focus()
    await engine.cancelJoin()
    await inMemory.account()!.leave(none)
    await kept.focus()
    expect(inMemory.state().left).toMatchObject({ lost: 0, isCleaned: true })
    expect(readSignedIn()).toBeNull()
    expect(kept.state().left).toBeNull()
    expect(await kept.waiting()).toEqual(["Kept in another page"])
  })

  it("is left alone by an answer about an older sign-in, that the account is deleted", async () => {
    const inMemory = await openJoined(false)
    const [sent, late] = [
      Promise.withResolvers<void>(),
      Promise.withResolvers<void>(),
    ]
    const sending = inMemory.send(async () => {
      sent.resolve()
      await late.promise
      return { status: "error", code: "ACCOUNT_DELETED", retryAfter: null }
    })
    await sent.promise
    const kept = await open()
    await kept.signIn("A")
    await kept.join()
    await kept.note("Algo", "Of the new account")
    late.resolve()
    await sending
    await kept.focus()
    expect(readSignedIn()).not.toBeNull()
    expect([inMemory.state().left, kept.state().left]).toEqual([null, null])
    expect(await kept.waiting()).toEqual(["Of the new account"])
  })
})

describe("an account deleted from somewhere else", () => {
  it("counts an edit saved while the page heard of it", async () => {
    const [tab, other] = [await openJoined(), await open()]
    let opens = 0
    const { asleep, wake } = sleepAt(
      tab,
      (step, name) => isAccount(step, name) && (opens += 1) === 1,
    )
    const { signIn } = readSignedIn()!
    const hearing = tab.account()!.hear("ACCOUNT_DELETED", signIn)
    await asleep
    expect(await other.note("Algo", "Just before")).not.toBeNull()
    wake()
    await hearing
    expect(await other.note("Algo", "Just after")).toBeNull()
    const left = { because: "deleted", lost: 1, isCleaned: true }
    expect(tab.state().left).toMatchObject(left)
    expect(await readBrowserStorage()).not.toMatch(/Just/)
  })

  it.each([
    ["which account it is", isLocal, false],
    ["its account", isAccount, false],
    ["which account it is, once", isLocal, true],
  ] as const)(
    "says how many edits are lost, though the browser could not read %s",
    async (_, when, isOnce) => {
      const tab = await openJoined()
      await tab.note("Algo", "Not sent")
      await pause()
      server.deleted.add("A")
      const asked = tab.ask()
      refuse(tab, when, isOnce)
      expect(await asked).toBe("ACCOUNT_DELETED")
      const { left } = tab.state()
      expect(left).toMatchObject({ because: "deleted", isCleaned: false })
      // Nothing is gone yet when it could not end the account.
      expect(left?.lost).toBe(when === isAccount ? 0 : 1)
      if (when === isAccount)
        expect(await readBrowserStorage()).toContain("Not sent")
      tab.onStep(null)
      await tab.cleanLeft()
      expect(tab.state().left).toMatchObject({ lost: 1, isCleaned: true })
      expect(await readBrowserStorage()).not.toContain("Not sent")
    },
  )

  it("counts the edits of the page and of the account kept next to it", async () => {
    const [inMemory, kept] = [await openJoined(false), await open()]
    await inMemory.note("Algo", "In memory")
    await kept.signIn("A")
    await kept.join()
    await kept.note("Algo", "One")
    await kept.note("Maths", "Two")
    server.deleted.add("A")
    expect(await inMemory.ask()).toBe("ACCOUNT_DELETED")
    expect(inMemory.state().left).toMatchObject({ lost: 3, isCleaned: true })
    await says(kept, 2)
  })

  const says = (tab: Tab, lost: number) =>
    vi.waitFor(() =>
      expect(tab.state().left).toMatchObject({
        because: "deleted",
        lost,
        isCleaned: true,
      }),
    )
  const isUntouched = async (tab: Tab, student: string) => {
    await pause()
    await tab.focus()
    expect([tab.student(), tab.state().left]).toEqual([student, null])
  }

  describe("on a page that could not remove it", () => {
    /** The browser opens a database `times` times for this page, then refuses. */
    const refuseAfter = (
      tab: Tab,
      times: number,
      when: (step: Step, name: string) => boolean,
    ) => {
      let seen = 0
      refuse(tab, (step, name) => when(step, name) && (seen += 1) > times)
    }
    const openTwo = async () => {
      const [tab, publicPage] = [await openJoined(), await open()]
      await tab.note("Algo", "Not sent")
      return [tab, publicPage] as const
    }

    it("is not said to be removed while nothing of it ended", async () => {
      const [tab, publicPage] = await openTwo()
      // It finds the account, and cannot end it.
      refuseAfter(publicPage, 1, isAccount)
      const gone = readSignedIn()!
      await expect(publicPage.deleteOnPublicPage()).rejects.toThrow("Refused")
      await pause()
      expect(await readBrowserStorage()).toContain("Not sent")
      expect(tab.state().left?.isCleaned ?? false).toBe(false)
      publicPage.onStep(null)
      await publicPage.deleteOnPublicPage(gone)
      await says(tab, 1)
      expect(await readBrowserStorage()).not.toContain("Not sent")
    })

    it("is said to be still here, and another page can remove it", async () => {
      const [tab, publicPage] = await openTwo()
      refuseAfter(publicPage, 1, isLocal)
      await expect(publicPage.deleteOnPublicPage()).rejects.toThrow("Refused")
      await isNotRemoved(tab, 1)
      expect(await readBrowserStorage()).toContain("Not sent")
      await tab.cleanLeft()
      await says(tab, 1)
      expect(await readBrowserStorage()).not.toContain("Not sent")
    })

    it.each([
      ["end it", isAccount, 0],
      ["empty it", isLocal, 1],
    ] as const)(
      "is said to be still here when a calendar could not %s",
      async (_, when, lost) => {
        const [tab, other] = await openTwo()
        await pause()
        server.deleted.add("A")
        const asked = other.ask()
        refuse(other, when)
        expect(await asked).toBe("ACCOUNT_DELETED")
        await isNotRemoved(other, lost)
        await isNotRemoved(tab, lost)
        await tab.cleanLeft()
        await says(tab, 1)
        expect(await readBrowserStorage()).not.toContain("Not sent")
      },
    )

    it("is said to be still here to a page with another sign-in", async () => {
      const [inMemory, kept] = [await openJoined(false), await open()]
      await kept.signIn("A")
      await kept.join()
      await kept.note("Algo", "Not sent")
      signInBrowser("A")
      server.deleted.add("A")
      refuseAfter(inMemory, 1, isLocal)
      expect(await inMemory.ask()).toBe("ACCOUNT_DELETED")
      expect(await readBrowserStorage()).toContain("Not sent")
      await isNotRemoved(kept, 1)
      await kept.cleanLeft()
      await says(kept, 1)
      expect(await readBrowserStorage()).not.toContain("Not sent")
    })
  })

  const isNotRemoved = (tab: Tab, lost: number) =>
    vi.waitFor(() =>
      expect(tab.state().left).toMatchObject({
        because: "deleted",
        lost,
        isCleaned: false,
      }),
    )

  /** The same news, late. */
  const tellLate = (news: DeletionNews) =>
    new BroadcastChannel(DELETION_CHANNEL).postMessage(news)

  describe.each([true, false])("in every page, box ticked: %s", (keep) => {
    const openTwo = async () => {
      const one = await openJoined(keep)
      const two = await open()
      await two.reload()
      if (!keep) await two.join()
      return [one, two] as const
    }

    it.each(["this page", "the other page"])(
      "says how many edits are lost when %s sends",
      async (sender) => {
        const [edited, other] = await openTwo()
        await edited.note("Algo", "Not sent")
        server.deleted.add("A")
        const sending = sender === "this page" ? edited : other
        expect(await sending.ask()).toBe("ACCOUNT_DELETED")
        await says(edited, 1)
        // In memory, only its own page knows of an edit.
        await says(other, keep ? 1 : 0)
        const stored = await readBrowserStorage()
        expect(stored).not.toContain("Not sent")
        expect(stored).not.toContain(personOf("A"))
      },
    )

    it("says that nothing is lost without an edit", async () => {
      const [one, two] = await openTwo()
      server.deleted.add("A")
      await one.ask()
      await says(one, 0)
      await says(two, 0)
    })

    it("counts once what two pages hear at the same time", async () => {
      const [one, two] = await openTwo()
      await one.note("Algo", "Not sent")
      const { signIn } = readSignedIn()!
      await Promise.all(
        [one, two].map((tab) => tab.account()!.hear("ACCOUNT_DELETED", signIn)),
      )
      await says(one, 1)
      await says(two, keep ? 1 : 0)
    })

    it.each(["B", "A"])(
      "leaves alone a page where %s signed in since",
      async (next) => {
        const [one, two] = await openTwo()
        const { id } = two.account()!
        const { signIn } = readSignedIn()!
        server.deleted.add("A")
        await one.ask()
        await says(two, 0)
        await two.signIn(next, keep)
        await two.join()
        await two.note("Algo", "Of the next")
        tellLate({ signIn, database: null, lost: 0 })
        tellLate({ signIn, database: id, lost: 2 })
        await isUntouched(two, next)
        expect(await two.waiting()).toEqual(["Of the next"])
      },
    )
  })

  it("is said by a page that was already empty when it heard why", async () => {
    const tab = await openJoined()
    const { id } = tab.account()!
    const { signIn } = readSignedIn()!
    await endKept((await readKept())!)
    await tab.focus()
    expect(tab.state().left).toMatchObject({ because: "signedOut", lost: 0 })
    tellLate({ signIn, database: id, lost: 2 })
    await says(tab, 2)
  })

  it("changes nothing in a page that another student emptied", async () => {
    const tab = await openJoined(false)
    const { signIn } = readSignedIn()!
    signInBrowser("B")
    await tab.focus()
    tellLate({ signIn, database: null, lost: 2 })
    tellLate({ signIn, database: null, lost: 2, isCleaned: false })
    await pause()
    expect(tab.state().left).toMatchObject({
      because: "otherAccount",
      lost: 0,
      isCleaned: true,
    })
  })
})

describe("the question of a page that slept", () => {
  const askB = async () => {
    const tab = await openJoined()
    await tab.signIn("B", false)
    expect(tab.state().question).not.toBeNull()
    return tab
  }

  it.each([
    ["the first student is back", () => signInBrowser("A"), "otherAccount"],
    ["B signed in again", () => signInBrowser("B", false), "otherAccount"],
    ["nobody is signed in any more", removeCookie, "signedOut"],
  ])("goes away when %s", async (_, change, because) => {
    for (const hear of [
      tellTabs,
      wakeTabs,
      () => window.dispatchEvent(new Event("focus")),
    ]) {
      const tab = await askB()
      change()
      hear()
      await vi.waitFor(() =>
        expect(tab.state()).toMatchObject({
          account: null,
          question: null,
          left: { because, lost: 0, isCleaned: true },
        }),
      )
      await tab.close()
      await emptyBrowser()
    }
  })

  it("stays while nothing changed, or when the browser cannot tell", async () => {
    const tab = await askB()
    const { question } = tab.state()
    wakeTabs()
    await pause()
    expect(tab.state().question).toBe(question)
    refuse(tab, isLocal)
    wakeTabs()
    await pause()
    expect(tab.state().question).toBe(question)
  })

  it("goes away when another page signs out while this one looks", async () => {
    const tab = await askB()
    const { asleep, wake } = sleepAt(tab, isLocal)
    wakeTabs()
    await asleep
    removeCookie()
    wake()
    await vi.waitFor(() =>
      expect(tab.state()).toMatchObject({
        question: null,
        left: { because: "signedOut", isCleaned: true },
      }),
    )
  })

  it("signs nobody out with an old [Cancel]", async () => {
    const tab = await askB()
    const other = await open()
    await other.remove(0)
    await other.join()
    await other.note("Algo", "New for B")
    await tab.cancel()
    await other.focus()
    await pause()
    expect(other.state().left).toBeNull()
    expect(await other.notes()).toEqual(["New for B"])
    expect(readSignedIn()?.person).toBe(personOf("B"))
  })

  it("says that [Cancel] failed when the browser keeps the cookie", async () => {
    const tab = await askB()
    const write = refuseCookies()
    await expect(tab.state().question!.cancel()).rejects.toThrow()
    write.mockRestore()
    await tab.cancel()
    expect([readSignedIn(), tab.student()]).toEqual([null, "A"])
  })
})

describe("a page that offers no account, in a browser that keeps one", () => {
  const openWithoutSwitch = async () => {
    window.__TIMECALENDAR_ENV__ = { VITE_ACCOUNT_SIGN_IN: "off" }
    const store = await import("../../calendar/store/calendarStore")
    await store.openWorkspace()
    const { status, subjects } = store.useWorkspaceStore.getState()
    const notes = Object.values(subjects).map(({ note }) => note)
    const { useAccountSession } = await import("./accountSession")
    const { question } = useAccountSession.getState()
    await store.closeWorkspace()
    return { status, notes, question }
  }
  beforeEach(async () => {
    const tab = await openJoined()
    await tab.note("Algo", "Private")
    await tab.close()
    vi.resetModules()
  })

  it("shows it to its student, signed in or not", async () => {
    const shown = { status: "ready", notes: ["Private"], question: null }
    expect(await openWithoutSwitch()).toEqual(shown)
    signInBrowser("A")
    expect(await openWithoutSwitch()).toEqual(shown)
  })

  it("does not show it, nor asks, when somebody else is signed in", async () => {
    signInBrowser("B", false)
    expect(await openWithoutSwitch()).toEqual({
      status: "loading",
      notes: [],
      question: null,
    })
  })

  it("opens no new account in its place", async () => {
    await emptyBrowser()
    signInBrowser("B")
    localStorage.setItem("tc_web_account_v1", "left by mistake")
    expect(await openWithoutSwitch()).toMatchObject({ status: "ready" })
    expect(await indexedDB.databases()).toHaveLength(1)
  })
})

describe("a newer account database during copyBack recovery", () => {
  const upgradeAccount = (name: string) =>
    new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 30)
      request.onupgradeneeded = () => request.result.createObjectStore("later")
      request.onsuccess = () => {
        request.result.close()
        resolve()
      }
      request.onerror = reject
    })

  it("rejects with OutdatedPageError and preserves local workspace and account marker", async () => {
    const tab = await open()
    await tab.addCalendar("token-local", "Local calendar")
    await tab.note("Algo", "Local before")
    await tab.signIn("A")
    await tab.join()
    await tab.addCalendar("token-account", "Account copy")
    await tab.note("Algo", "In the copy")
    await tab.apply({ do: "setAside", savedAt: new Date().toISOString() })
    const engine = engineOf(tab)
    await engine.start()
    const { readRest, endRest } = tab.account()!
    expect(await endRest(await readRest())).toBeNull()
    expect(await engine.putBack(await revisionOf(tab))).toEqual({
      step: "done",
    })
    const kept = (await readKept())!
    expect(kept).not.toBeNull()
    await tab.close()

    await upgradeAccount(kept.database)

    await expect(finish(kept, "copyBack")).rejects.toMatchObject({
      name: "OutdatedPageError",
    })
    expect(await findKeptForOpen(null)).toMatchObject({
      kept,
      isJoined: true,
      summary: null,
      state: null,
    })
    expect(await readKept()).toEqual(kept)
    expect(hasAccountSignal()).toBe(true)

    const local = await openLocalDatabase(vi.fn())
    try {
      const [calendars, subjects] = await local.transaction(async (tables) => [
        await tables.all("calendars"),
        await tables.all("subjects"),
      ])
      expect(calendars.map(({ name }) => name)).toEqual(["Local calendar"])
      expect(subjects.map(({ note }) => note)).toEqual(["Local before"])
    } finally {
      local.close()
    }
  })
})
