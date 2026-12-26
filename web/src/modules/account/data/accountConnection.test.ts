import "fake-indexeddb/auto"
import type { Json } from "@timecalendar/client-core/sync"
import Dexie from "dexie"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type * as Engine from "@timecalendar/client-core/sync/engine"
import type { DeletionResult } from "@/modules/account-deletion/types/deletion"
import { toPersonalWorkspaceEvent } from "@/modules/calendar/business/personalEvents"
import { DATABASE_NAME } from "@/modules/calendar/store/localDatabase"
import { LEGACY_STORAGE_KEY } from "@/modules/calendar/store/legacyWorkspace"
import { readBrowserStorage } from "@/modules/sync/testing/browserStorage"
import { installBrowserLocks } from "@/modules/sync/testing/browserLocks"
import {
  deleteElsewhere,
  identityOf,
  inAccount,
  newWorld,
  openJoined,
  openOtherDevice,
  openPage,
  personOf,
  removeCookie,
  schoolCalendar,
  server,
  signIn,
  signInBrowser,
  type Page,
  world,
} from "../testing/accountBrowser"

// What the screens ask, with the real storage, engine and connection of the
// website. The model server of client-core stands behind the web server.

const ENGINE = "@timecalendar/client-core/sync/engine"
const HOUR = 3_600_000
const DAY = 24 * HOUR
const EVENT = {
  title: "Handball",
  color: "#EF4444",
  time: {
    startsAt: new Date("2026-12-16T18:00:00.000Z"),
    endsAt: new Date("2026-12-16T19:30:00.000Z"),
  },
  location: null,
  description: null,
}
const notesOf = (name: string) =>
  inAccount(name, "subject").map(({ note }) => note)
/** Each write in an account moves it. */
const positionOf = (name: string) =>
  world.model.getCourse(personOf(name))!.position
const soon = { timeout: 5000, interval: 20 }
vi.setConfig({ testTimeout: 15_000 })

beforeEach(async () => {
  installBrowserLocks()
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => server.isOnline)
  await newWorld()
})
afterEach(async () => {
  await newWorld()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Holds the engine of the next page just after its start, until `goOn`. */
function holdStart() {
  const started = Promise.withResolvers<void>()
  const held = Promise.withResolvers<void>()
  const onNewsAsked = vi.fn(() => () => {})
  vi.doMock("@/modules/calendar/store/accountNews", () => ({
    askForNews: () => {},
    onNewsAsked,
  }))
  vi.doMock(ENGINE, async (original) => {
    const engine = await original<typeof Engine>()
    const createSyncClient: typeof engine.createSyncClient = (options) => {
      const client = engine.createSyncClient(options)
      const start = async () => {
        await client.start()
        started.resolve()
        await held.promise
      }
      return { ...client, start }
    }
    return { ...engine, createSyncClient }
  })
  return { started: started.promise, goOn: held.resolve, onNewsAsked }
}

describe("a page that leaves its account while the engine starts", () => {
  afterEach(() => {
    vi.doUnmock("@/modules/calendar/store/accountNews")
    vi.doUnmock(ENGINE)
  })

  it.each([
    ["follows nothing for it", true, 0],
    ["follows it when it stays", false, 1],
  ])("%s", async (_, leaves, times) => {
    await (await openJoined("A")).close()
    const { started, goOn, onNewsAsked } = holdStart()
    const countOf = (
      { mock }: { mock: { calls: unknown[][] } },
      name: string,
    ) => mock.calls.filter(([type]) => type === name).length

    const opened = openPage()
    await started
    const listen = vi.spyOn(window, "addEventListener")
    const listenPage = vi.spyOn(document, "addEventListener")
    const { useAccountSession } =
      await import("@/modules/sync/session/accountSession")
    if (leaves) useAccountSession.setState({ account: null })
    goOn()
    const page = await opened
    await page.client.listOffers()

    expect(onNewsAsked).toHaveBeenCalledTimes(times)
    expect(countOf(listen, "online")).toBe(times)
    expect(countOf(listenPage, "visibilitychange")).toBe(times)
  })
})

describe("a browser without an account", () => {
  it("asks nobody anything while the switch is off", async () => {
    world.isOn = false
    expect((await openPage()).found).toBeNull()
    expect(world.calls).toEqual([])
  })

  it("shows nothing when our server does not offer the sign-in", async () => {
    world.isOffered = false
    expect((await openPage()).found).toBeNull()
  })

  it("offers the sign-in, and comes back to the same page", async () => {
    const { account } = await openPage("/app?view=week")
    expect(account.session.identity).toBeNull()
    expect(account.session.arrival).toBeNull()
    const href = new URL(
      account.session.signInHref("google", true),
      window.location.origin,
    )
    expect(href.pathname).toBe("/auth/sign-in")
    expect(Object.fromEntries(href.searchParams)).toEqual({
      lang: "fr",
      method: "google",
      stay: "1",
      to: "/app?view=week&signedIn=1",
    })
  })

  it("says once why a sign-in did not work", async () => {
    const page = await openPage("/app?view=week&signedIn=1&notice=unavailable")
    expect(page.account.session.arrival).toBe("signInUnavailable")
    expect(window.location.search).toBe("?view=week")
    // The calendar is shown again on the same page.
    expect((await page.openAgain())!.session.arrival).toBeNull()
  })

  it("opens on the ways to sign in, once", async () => {
    const first = await openPage("/app?view=week")
    const { choiceHref } = first.account.session
    expect(choiceHref).toBe("/app?view=week&choice=1")
    await first.close()
    const page = await openPage(choiceHref)
    expect(page.account.session.arrival).toBe("choose")
    expect(window.location.search).toBe("?view=week")
    // Loaded again, or found again with the Back button.
    await page.close()
    const again = await openPage(window.location.pathname)
    expect(again.account.session.arrival).toBeNull()
  })

  it("says nothing to who gave up", async () => {
    const page = await openPage("/app?signedIn=1")
    expect(page.account.session.arrival).toBeNull()
    expect(window.location.search).toBe("")
  })
})

describe("joining", () => {
  it("lets the timetables be refreshed while the student reads the question", async () => {
    const before = await openPage()
    const { input, sync } = schoolCalendar("l3-info", "L3 Info")
    await before.actions.addCalendar(input, sync)
    await before.close()
    const page = await signIn("A")
    expect(await page.account.session.join()).toMatchObject({ step: "ask" })

    const reported = vi.spyOn(console, "error").mockReturnValue()
    const now = new Date().toISOString()
    await page.actions.applySyncResults([sync.result], now)
    expect(reported).not.toHaveBeenCalled()
    // It is on the screen, and the next refresh saves it.
    expect(Object.keys(page.workspace().eventCache)).toEqual([input.token])
  })

  it("gives all that this browser holds to a new account", async () => {
    const before = await openPage()
    const { input, sync } = schoolCalendar("l3-info", "L3 Info")
    await before.actions.addCalendar(input, sync)
    await before.note("Réseaux", "Bring the cable")
    const [event] = sync.result.events
    await before.actions.hideClass(event!, "occurrence")
    const saved = await before.actions.addPersonalEvent(EVENT)
    await before.actions.addTask(event!, "Read chapter 4")
    await before.close()

    const page = await signIn("A")
    expect(page.account.session.arrival).toBe("signedIn")
    expect(window.location.search).toBe("")
    expect(page.account.session.identity).toEqual(identityOf("A"))
    expect(world.calls).not.toContain("startAccount")

    const asked = await page.account.session.join()
    expect(asked).toMatchObject({
      step: "ask",
      sheet: {
        account: "notStarted",
        onDevice: {
          calendars: ["L3 Info"],
          personalEvents: 1,
          tasks: 1,
          subjects: 1,
          classMarks: 1,
        },
      },
    })
    // Nothing left this browser before the answer.
    expect(world.calls).not.toContain("startAccount")
    expect(world.model.read(personOf("A"))).toEqual([])

    expect(await page.client.answerJoin("add")).toMatchObject({ step: "done" })
    await vi.waitFor(() => expect(page.status()).toBe("upToDate"), soon)
    expect(notesOf("A")).toEqual(["Bring the cable"])
    expect(inAccount("A", "calendar")).toMatchObject([{ name: "L3 Info" }])
    expect(inAccount("A", "classMark")).toMatchObject([{ hidden: true }])
    expect(inAccount("A", "personalEvent")).toMatchObject([
      { title: "Handball" },
    ])
    expect(inAccount("A", "task")).toMatchObject([{ text: "Read chapter 4" }])
    expect(saved?.value).toBeTruthy()
  })

  describe("sends right after, without an edit or a return", () => {
    const bring = async (name: string) => {
      const before = await openPage()
      await before.note("Réseaux", "Brought")
      await before.close()
      const page = await signIn(name)
      expect(await page.account.session.join()).toMatchObject({ step: "ask" })
      expect(await page.client.answerJoin("add")).toMatchObject({
        step: "done",
      })
      return page
    }
    /** Shorter than the wait after an edit. */
    const atOnce = { timeout: 1000, interval: 10 }

    it.each(["visible", "hidden"])("in a %s page", async (visibility) => {
      vi.spyOn(document, "hidden", "get").mockReturnValue(
        visibility === "hidden",
      )
      await bring("A")
      await vi.waitFor(() => expect(notesOf("A")).toEqual(["Brought"]), atOnce)
    })

    it("before another device can write the same field", async () => {
      await bring("A")
      await vi.waitFor(() => expect(notesOf("A")).toEqual(["Brought"]), atOnce)
      const phone = await openOtherDevice("A")
      expect((await phone.storage.read("all")).records).toMatchObject([
        { fields: { note: "Brought" } },
      ])
    })

    it.each(["visible", "hidden"])(
      "in the next page, %s, when the first one was closed before",
      async (visibility) => {
        world.losesEdits = true
        const page = await bring("A")
        await page.close()
        expect(notesOf("A")).toEqual([])
        world.losesEdits = false
        vi.spyOn(document, "hidden", "get").mockReturnValue(
          visibility === "hidden",
        )
        const next = await openPage()
        await vi.waitFor(
          () => expect(notesOf("A")).toEqual(["Brought"]),
          atOnce,
        )
        expect(next.notes()).toEqual(["Brought"])
      },
    )
  })

  it("has nothing to choose when somebody signed in again since", async () => {
    signInBrowser("A", true)
    const page = await openPage("/app?choice=1")
    expect(page.account.session.arrival).toBe("back")
    expect(window.location.search).toBe("")
  })

  it("changes nothing when the student cancels", async () => {
    const before = await openPage()
    await before.note("Réseaux", "Only here")
    await before.close()
    const kept = await readBrowserStorage()

    const page = await signIn("A")
    await page.account.session.join()
    await page.client.cancelJoin()
    await page.account.session.end()
    await page.close()

    expect(server.session).toBeNull()
    expect(world.model.readAccount(personOf("A"))).toMatchObject({
      answer: { status: "none" },
    })
    expect((await openPage()).notes()).toEqual(["Only here"])
    await vi.waitFor(
      async () => expect(await readBrowserStorage()).toBe(kept),
      soon,
    )
  })

  it("asks again after a page that was closed at the question", async () => {
    const before = await openPage()
    await before.note("Réseaux", "Only here")
    await before.close()
    await (await signIn("A")).close()
    const page = await openPage()
    expect(page.account.session.arrival).toBe("back")
    expect(await page.account.session.join()).toMatchObject({ step: "ask" })
  })

  it("tells no network from a server that does not answer", async () => {
    const page = await signIn("A")
    server.isOnline = false
    expect(await page.account.session.join()).toEqual({
      step: "failed",
      reason: "offline",
    })
    server.isOnline = true
    world.refuse = () => ({ status: "none", isOffline: false })
    expect(await page.account.session.join()).toEqual({
      step: "failed",
      reason: "unavailable",
    })
    // The login server is down: that ends no session.
    expect(page.state().isSignedIn).toBe(true)
  })

  it("does not say that the browser is full for another failure", async () => {
    const page = await signIn("A")
    world.refuse = (route) =>
      route === "startAccount"
        ? { status: "error", code: "NEW_ACCOUNTS_PAUSED", retryAfter: null }
        : null
    const step = await page.account.session.join()
    expect(
      step.step === "ask" ? await page.client.answerJoin("add") : step,
    ).toEqual({ step: "failed", reason: "newAccountsPaused" })
    expect(page.account.session.isFull()).toBe(false)
  })
})

/** Another device writes a text in a task whose event this page deletes. */
async function loseText(page: Page) {
  const saved = await page.actions.addPersonalEvent(EVENT)
  const id = saved!.value
  const owner = {
    uid: id,
    personalId: id,
    title: EVENT.title,
    start: "2026-12-16T18:00:00.000Z",
    end: "2026-12-16T19:30:00.000Z",
  } as Parameters<typeof page.actions.addTask>[0]
  await page.actions.addTask(owner, "Bring a ball")
  await page.client.syncNow()
  const phone = await openOtherDevice("A")
  const [task] = (await phone.storage.read("all")).records.filter(
    ({ kind }) => kind === "task",
  )
  await phone.storage.save([
    { do: "change", ...task!, fields: { text: "Bring two balls" } },
  ])
  await phone.client.syncNow()

  // This browser did not see that text, and deletes the event.
  await page.actions.removePersonalEvent(id)
  await page.client.syncNow()
}

describe("an edit", () => {
  it("goes to the account and to the other devices, both ways", async () => {
    const page = await openJoined("A")
    const phone = await openOtherDevice("A")
    await page.note("Réseaux", "Typed on the website")
    // Without a word of the student: two seconds after the last edit.
    await vi.waitFor(
      () => expect(notesOf("A")).toEqual(["Typed on the website"]),
      soon,
    )
    await phone.client.syncNow()
    const { records } = await phone.storage.read("all")
    expect(records).toMatchObject([
      { kind: "subject", fields: { note: "Typed on the website" } },
    ])
    await phone.storage.save([
      {
        do: "change",
        kind: "subject",
        record: records[0]!.record,
        fields: { note: "Typed on the phone" },
      },
    ])
    await phone.client.syncNow()
    await page.client.syncNow()
    await vi.waitFor(
      () => expect(page.notes()).toEqual(["Typed on the phone"]),
      soon,
    )
  })

  it("is sent once by another tab when its own is closed", async () => {
    const first = await openJoined("A")
    const second = await openPage()
    server.isOnline = false
    await first.note("Réseaux", "Closed too soon")
    await first.close()
    server.isOnline = true
    await second.client.syncNow()
    expect(notesOf("A")).toEqual(["Closed too soon"])
    const before = positionOf("A")
    await second.client.syncNow()
    expect(positionOf("A")).toBe(before)
    expect(second.status()).toBe("upToDate")
  })

  it("is counted once when the answer to it is lost", async () => {
    const page = await openJoined("A")
    await page.note("Réseaux", "Sent twice")
    const before = positionOf("A")
    world.losing.add("sync")
    await page.client.syncNow()
    await page.client.syncNow()
    expect(world.losing.size).toBe(0)
    expect(positionOf("A")).toBe(before + 1)
    expect(notesOf("A")).toEqual(["Sent twice"])
    expect(page.status()).toBe("upToDate")
  })

  it("that loses against a deletion is offered back, with its event", async () => {
    const page = await openJoined("A")
    await loseText(page)
    expect(inAccount("A", "personalEvent")).toEqual([])
    expect(inAccount("A", "task")).toEqual([])
    const offers = await page.client.listOffers()
    expect(offers).toMatchObject([
      {
        kind: "personalEvent",
        name: "Handball",
        tasks: [{ fields: { text: "Bring two balls" } }],
      },
    ])
    await page.client.restoreOffer(offers[0]!)
    await page.client.syncNow()
    expect(inAccount("A", "personalEvent")).toMatchObject([
      { title: "Handball" },
    ])
    expect(inAccount("A", "task")).toMatchObject([{ text: "Bring two balls" }])
  })

  it("is shown as waiting in every tab", async () => {
    const first = await openJoined("A")
    const second = await openPage()
    server.isOnline = false
    await first.note("Réseaux", "Not yet")
    await vi.waitFor(
      () => expect(second.client.getState()).toMatchObject({ waiting: 1 }),
      soon,
    )
  })
})

describe.each([
  { choice: "yes", title: "Handball", type: "exam" },
  { choice: "no", title: "Partiel de handball", type: "personal" },
])("an event marked on the phone, $choice", ({ choice, title, type }) => {
  const shownIn = (page: Page) =>
    page
      .workspace()
      .personalEvents.map((row) => toPersonalWorkspaceEvent(row, ""))
      .map((event) => ({ title: event.title, type: event.type }))

  /** The website adds the event, and the phone marks it. */
  async function openMarked() {
    const page = await openJoined("A")
    const id = (await page.actions.addPersonalEvent({ ...EVENT, title }))!.value
    await page.client.syncNow()
    const phone = await openOtherDevice("A")
    const change = async (fields: Record<string, string>) => {
      const ref = { kind: "personalEvent", record: id }
      await phone.storage.save([{ do: "change", ...ref, fields }])
      await phone.client.syncNow()
    }
    await change({ exam: choice })
    await page.client.syncNow()
    await vi.waitFor(
      () => expect(shownIn(page)).toEqual([{ title, type }]),
      soon,
    )
    return { page, id, change }
  }

  it("keeps its mark through an edit on the website", async () => {
    const { page, id } = await openMarked()
    await page.actions.changePersonalEvent(id, { location: "Gymnase" })
    await page.client.syncNow()
    expect(shownIn(page)).toEqual([{ title, type }])
    expect(inAccount("A", "personalEvent")).toMatchObject([
      { title, location: "Gymnase", exam: choice },
    ])
  })

  it("comes back with its mark when a deletion is undone", async () => {
    const { page, id } = await openMarked()
    const removed = await page.actions.removePersonalEvent(id)
    await page.client.syncNow()
    expect(inAccount("A", "personalEvent")).toEqual([])
    await removed!.undo()
    await page.client.syncNow()
    expect(shownIn(page)).toEqual([{ title, type }])
    expect(inAccount("A", "personalEvent")).toMatchObject([
      { title, exam: choice },
    ])
  })

  it("comes back with its mark when its text is offered back", async () => {
    const { page, id, change } = await openMarked()
    // This browser did not see that text, and deletes the event.
    await change({ description: "Salle B" })
    await page.actions.removePersonalEvent(id)
    await page.client.syncNow()
    expect(inAccount("A", "personalEvent")).toEqual([])
    const [offer] = await page.client.listOffers()
    await page.client.restoreOffer(offer!)
    await page.client.syncNow()
    expect(inAccount("A", "personalEvent")).toMatchObject([
      { title, description: "Salle B", exam: choice },
    ])
    await vi.waitFor(
      () => expect(shownIn(page)).toEqual([{ title, type }]),
      soon,
    )
  })

  it("goes with its mark from this browser to an account", async () => {
    const before = await openPage()
    const saved = await before.actions.addPersonalEvent({ ...EVENT, title })
    await before.close()
    const exam = choice === "yes" ? "forced" : "dismissed"
    const local = await new Dexie(DATABASE_NAME).open()
    await local.table("personalEvents").update(saved!.value, { exam })
    local.close()
    const page = await openJoined("B")
    expect(shownIn(page)).toEqual([{ title, type }])
    expect(inAccount("B", "personalEvent")).toMatchObject([
      { title, exam: choice },
    ])
  })
})

describe("a field of a newer version on a personal event", () => {
  const REMINDER = { minutesBefore: 15 }

  /** Our API of a later day: it also keeps `reminder`. Gives what is sent to it. */
  function keepReminder() {
    const reminders = new Map<string, Json>()
    const sent: { record: string; set: unknown; isDeletion: boolean }[] = []
    const sync = world.model.sync.bind(world.model)
    vi.spyOn(world.model, "sync").mockImplementation((person, request) => {
      const changes = request.changes.map((change) => {
        const { record, set, delete: deleted } = change
        sent.push({ record, set, isDeletion: deleted === true })
        if (!set || !("reminder" in set)) return change
        const { reminder, ...rest } = set
        reminders.set(record, reminder)
        return { ...change, set: rest }
      })
      const said = sync(person, { ...request, changes })
      if ("error" in said) return said
      const records = said.answer.records.map((record) =>
        record.fields && reminders.has(record.record)
          ? {
              ...record,
              fields: {
                ...record.fields,
                reminder: reminders.get(record.record)!,
              },
            }
          : record,
      )
      return { answer: { ...said.answer, records } as typeof said.answer }
    })
    return { reminders, sent }
  }

  const shownIn = (page: Page) => page.workspace().personalEvents

  it.each([true, false])(
    "comes back when a deletion is undone, once our server knew of it: %s",
    async (isSent) => {
      // Another device adds the event, and the website never writes that field.
      const phone = await openJoined("A")
      const id = (await phone.actions.addPersonalEvent(EVENT))!.value
      await phone.client.syncNow()
      await phone.signOut()
      await phone.close()
      const { reminders, sent } = keepReminder()
      reminders.set(id, REMINDER)
      const page = await openJoined("A")
      expect(shownIn(page)).toMatchObject([{ id, reminder: REMINDER }])
      sent.length = 0

      const removed = await page.actions.removePersonalEvent(id)
      if (isSent) {
        await page.client.syncNow()
        expect(sent).toMatchObject([{ record: id, isDeletion: true }])
        expect(inAccount("A", "personalEvent")).toEqual([])
      }
      await removed!.undo()
      await page.client.syncNow()

      expect(shownIn(page)).toMatchObject([
        { title: EVENT.title, reminder: REMINDER },
      ])
      expect(inAccount("A", "personalEvent")).toMatchObject([
        { title: EVENT.title },
      ])
      const creation = sent.findLast(({ isDeletion }) => !isDeletion)
      if (isSent)
        expect(creation?.set).toMatchObject({
          title: EVENT.title,
          reminder: REMINDER,
        })
      // A browser that has nothing yet receives it whole.
      await page.signOut()
      await page.close()
      expect(shownIn(await openJoined("A"))).toMatchObject([
        { title: EVENT.title, reminder: REMINDER },
      ])
    },
  )
})

describe("the next student", () => {
  it("receives nothing of the tab of the one before", async () => {
    const first = await openJoined("A")
    await first.note("Réseaux", "Of A")
    signInBrowser("B")
    await first.client.syncNow()
    expect(world.model.read(personOf("B"))).toEqual([])
    expect(first.state().account).toBeNull()
    expect(first.account.session.left.get()).toMatchObject({
      because: "otherAccount",
    })
    expect(first.notes()).toEqual([])
    // And the old tab cannot end the session of the new student.
    await first.account.session.end()
    expect(server.session?.person).toBe("B")
  })

  it("must first say what becomes of the account kept here", async () => {
    const first = await openJoined("A")
    server.isOnline = false
    await first.note("Réseaux", "Of A")
    await first.close()
    server.isOnline = true
    removeCookie()
    const page = await signIn("B")
    expect(page.account.session.question.get()).toMatchObject({
      unsent: 1,
      identity: identityOf("B"),
    })
    // The mark waits for the page that comes after the answer.
    expect(window.location.search).toBe("?signedIn=1")
    expect(await page.account.session.question.get()!.remove(1)).toMatchObject({
      status: "done",
    })
    const next = await openPage("/app?signedIn=1")
    expect(next.account.session.arrival).toBe("signedIn")
    expect(next.account.session.identity).toEqual(identityOf("B"))
    expect(next.notes()).toEqual([])
  })
})

describe("an answer about an earlier sign-in", () => {
  it("does not name the student of before in the question of the next one", async () => {
    await (await openJoined("A")).close()
    const page = await openPage("/app", () => signInBrowser("B"))
    expect(page.account.session.question.get()).toMatchObject({
      identity: identityOf("B"),
    })
  })

  it("names nobody when our server does not answer again", async () => {
    await (await openJoined("A")).close()
    const page = await openPage("/app", () => {
      signInBrowser("B")
      server.isOnline = false
    })
    expect(page.account.session.question.get()).toMatchObject({
      identity: null,
    })
  })

  it("does not confirm with Apple for the next one", async () => {
    world.isAppleConfirmed = true
    await (await openJoined("A")).close()
    const page = await openPage("/app?appleConfirmed=1", () =>
      signInBrowser("A"),
    )
    expect(page.state().account).not.toBeNull()
    expect(page.account.session.arrival).toBeNull()
  })
})

/** What [Cancel] does, as in `useJoin`. */
const cancel = async ({ client, account }: Page) => {
  await client.cancelJoin()
  await account.session.end()
}

describe("a question open in two tabs", () => {
  const openTwo = async () => {
    const before = await openPage()
    await before.note("Algo", "Of before")
    await before.close()
    const first = await signIn("A")
    const second = await openPage()
    for (const page of [first, second])
      expect(await page.account.session.join()).toMatchObject({ step: "ask" })
    return [first, second] as const
  }
  it.each([
    ["add", "cancel"],
    ["add", "doNotAdd"],
    ["add", "add"],
    ["doNotAdd", "cancel"],
    ["doNotAdd", "add"],
    ["doNotAdd", "doNotAdd"],
  ] as const)(
    "has one answer, the first: %s, then %s",
    async (answer, late) => {
      const [first, second] = await openTwo()
      expect(await first.client.answerJoin(answer)).toMatchObject({
        step: "done",
      })
      await first.note("Réseaux", "Between the two")
      if (late === "cancel") await cancel(second)
      else
        expect(await second.client.answerJoin(late)).toMatchObject({
          step: "done",
        })

      const notes = [
        ...(answer === "add" ? ["Of before"] : []),
        "Between the two",
      ]
      expect(server.session?.person).toBe("A")
      await second.client.syncNow()
      await first.client.syncNow()
      for (const page of [first, second]) {
        expect(page.account.session.left.get()).toBeNull()
        expect(page.status()).toBe("upToDate")
        await vi.waitFor(
          () => expect(page.notes().toSorted()).toEqual(notes.toSorted()),
          soon,
        )
      }
      expect(new Set(notesOf("A"))).toEqual(new Set(notes))
    },
  )

  it("is over for both when one of them cancels it", async () => {
    const [first, second] = await openTwo()
    await cancel(second)
    expect(server.session).toBeNull()
    await vi.waitFor(
      () =>
        expect(first.account.session.left.get()).toMatchObject({
          because: "signedOut",
        }),
      soon,
    )
    await first.close()
    await second.close()
    expect((await openPage()).notes()).toEqual(["Of before"])
  })
})

describe("after our server lost the account", () => {
  /** An account that only this browser still has. */
  const openLost = async ({
    keep = true,
    before = false,
    withOffer = false,
  } = {}) => {
    world.model.backUp()
    if (before) {
      const page = await openPage()
      await page.note("Algo", "Of before")
      await page.close()
    }
    const page = await openJoined("A", { keep })
    if (withOffer) await loseText(page)
    await page.note("Réseaux", "Only here")
    await page.client.syncNow()
    expect(world.model.restore(0)).toBe(true)
    await page.client.syncNow()
    expect(page.status()).toBe("notStarted")
    return page
  }
  const askAgain = async (page: Page) =>
    expect(await page.account.session.join()).toMatchObject({ step: "ask" })
  /** [Resume], then [Do not add]. */
  const refuse = async (page: Page) => {
    await askAgain(page)
    expect(await page.client.answerJoin("doNotAdd")).toMatchObject({
      step: "done",
    })
    expect(page.notes()).toEqual([])
    expect(page.client.getState()).toMatchObject({ setAside: {} })
  }

  it.each([true, false])(
    "goes back to where it was when the student cancels, box ticked: %s",
    async (keep) => {
      const page = await openLost({ keep })
      await askAgain(page)
      await page.client.cancelJoin()
      await page.account.session.end()
      expect(page.status()).toBe("notStarted")
      expect(page.account.session.left.get()).toBeNull()
      expect(server.session?.person).toBe("A")
      expect(page.notes()).toEqual(["Only here"])
      // And the student can still change their mind.
      await askAgain(page)
      await page.client.answerJoin("add")
      await vi.waitFor(() => expect(notesOf("A")).toEqual(["Only here"]), soon)
    },
  )

  it("asks again when another tab set something aside since the question", async () => {
    world.model.backUp()
    const page = await openJoined("A")
    await page.note("Réseaux", "Only here")
    await page.client.syncNow()
    const other = await openPage()
    const { session } = page.account
    const { count, revision } = await page.client.prepareSignOut()
    const rest = await session.readRest()
    expect([count, rest.unsent, rest.aside]).toEqual([0, 0, 0])

    expect(world.model.restore(0)).toBe(true)
    await other.client.syncNow()
    await refuse(other)

    const now = await session.endRest(rest)
    expect(now).toMatchObject({ aside: 1 })
    expect(await readBrowserStorage()).toContain("Only here")
    // Once the student knows, it goes.
    expect(await session.endRest(now!)).toBeNull()
    const step = await page.client.signOut("remove", revision)
    if (step.step === "ask")
      await page.client.signOut("remove", step.list.revision)
    await session.end()
    expect(await readBrowserStorage()).not.toContain("Only here")
  })

  it("tells the next student what they remove, as a sign-out does", async () => {
    const page = await openLost({ before: true })
    const { count } = await page.client.prepareSignOut()
    expect(count).toBe(2)
    await page.close()
    const next = await signIn("B")
    const question = next.account.session.question.get()!
    expect(question.unsent).toBe(count)
    expect(await question.remove(0)).toEqual({ status: "ask", unsent: count })
    expect(await readBrowserStorage()).toContain("Only here")
  })

  it("counts an item once that was set aside and written again", async () => {
    const page = await openLost({ before: true })
    await refuse(page)
    world.losesEdits = true
    await page.note("Réseaux", "Again")
    const { count } = await page.client.prepareSignOut()
    const { aside } = await page.account.session.readRest()
    await page.close()
    const next = await signIn("B")
    const question = next.account.session.question.get()!
    expect(count + aside).toBe(question.unsent)
    expect(question.unsent).toBe(2)
  })

  it("counts every item while nobody knows what the server still has", async () => {
    const page = await openJoined("A")
    await page.note("Algo", "Old")
    await page.client.syncNow()
    world.model.backUp()
    await page.note("Réseaux", "New")
    await page.client.syncNow()
    expect(world.model.restore(0)).toBe(true)
    // The page hears of the restore, and nothing after that.
    let answers = 0
    world.refuse = () =>
      answers++ === 0 ? null : { status: "none", isOffline: false }
    await page.client.syncNow()
    const { count } = await page.client.prepareSignOut()
    expect(count).toBe(2)
    await page.close()
    world.refuse = () => null
    const next = await signIn("B")
    expect(next.account.session.question.get()!.unsent).toBe(count)
  })

  it.each([true, false])(
    "puts back what was set aside that day, with a calendar of before: %s",
    async (before) => {
      const page = await openLost({ before })
      const all = page.notes().toSorted()
      await refuse(page)
      expect(await page.account.session.readRest()).toMatchObject({
        hasBefore: true,
        // Only a button brings the copy of the account back.
        comesBack: false,
        aside: all.length,
      })
      expect(await page.signOut("putBack")).toEqual({ step: "done" })
      expect(page.account.session.left.get()).toMatchObject({
        lost: 0,
        isCleaned: true,
        hasBefore: true,
      })
      await page.close()
      const next = await openPage()
      expect(next.notes().toSorted()).toEqual(all)
      // It is the calendar of this browser again, to edit.
      await next.note("Compta", "New")
      await vi.waitFor(() => expect(next.notes()).toContain("New"), soon)
      expect(notesOf("A")).toEqual([])
    },
  )

  it("puts it back at the next opening when the page closed in the middle", async () => {
    const page = await openLost({ before: true })
    await refuse(page)
    const { revision } = await page.client.prepareSignOut()
    const { session } = page.account
    expect(await session.endRest(await session.readRest())).toBeNull()
    expect(await page.client.putBack(revision)).toEqual({ step: "done" })
    await page.close()
    expect((await openPage()).notes().toSorted()).toEqual([
      "Of before",
      "Only here",
    ])
  })

  it.each(["add", "doNotAdd"] as const)(
    "still offers the text that lost against a deletion, answer: %s",
    async (answer) => {
      const page = await openLost({ withOffer: true })
      const offers = await page.client.listOffers()
      expect(offers).toMatchObject([{ name: "Handball" }])
      await askAgain(page)
      await page.client.answerJoin(answer)
      await page.client.syncNow()
      expect(page.status()).toBe("upToDate")
      expect(await page.client.listOffers()).toEqual(offers)

      // Leaving loses it, and says so in this page and to the next student.
      const { count } = await page.client.prepareSignOut()
      const { aside } = await page.account.session.readRest()
      expect([count, aside]).toEqual(answer === "add" ? [1, 0] : [1, 1])
      await page.close()
      const next = await signIn("B")
      const question = next.account.session.question.get()!
      expect(question.unsent).toBe(count + aside)
      expect(await question.remove(question.unsent)).toEqual({ status: "done" })
      expect(await readBrowserStorage()).not.toContain("Handball")
    },
  )

  it("counts what was set aside as lost when nothing puts it back", async () => {
    const page = await openLost({ before: true })
    await refuse(page)
    // For the next student too.
    await page.close()
    const next = await signIn("B")
    expect(next.account.session.question.get()!.unsent).toBe(2)
    await next.account.session.question.get()!.cancel()
    await next.close()

    const again = await openJoined("A")
    expect((await again.account.session.readRest()).aside).toBe(2)
    expect(await again.signOut()).toEqual({ step: "done" })
    await again.close()
    expect((await openPage()).notes()).toEqual([])
    expect(await readBrowserStorage()).not.toContain("Only here")
  })

  it.each([false, true])(
    "has nothing left to lose or to put back in a page that keeps nothing, database blocked: %s",
    async (isBlocked) => {
      if (isBlocked) {
        localStorage.setItem(
          LEGACY_STORAGE_KEY,
          JSON.stringify({
            subjects: { Algo: { rawTitle: "Algo", note: "Of before" } },
          }),
        )
        vi.spyOn(indexedDB, "open").mockImplementation(() => {
          throw new DOMException("blocked", "InvalidStateError")
        })
        vi.spyOn(console, "error").mockImplementation(() => {})
      }
      const page = await openLost({ keep: isBlocked })
      await refuse(page)
      expect(await page.account.session.readRest()).toMatchObject({
        hasBefore: false,
        aside: 0,
      })
      // What the student writes next still counts.
      world.losesEdits = true
      await page.note("Réseaux", "Again")
      expect((await page.client.prepareSignOut()).count).toBe(1)
      world.losesEdits = false
      await page.client.syncNow()
      expect(await page.signOut()).toEqual({ step: "done" })
      expect(page.account.session.left.get()).toMatchObject({ lost: 0 })
      expect(await readBrowserStorage()).not.toMatch(/Only here|Of before/)
    },
  )

  it("loses nothing of what was set aside and added", async () => {
    const page = await openLost()
    await askAgain(page)
    await page.client.answerJoin("add")
    await page.client.syncNow()
    expect(await page.account.session.readRest()).toMatchObject({ aside: 0 })
    expect(notesOf("A")).toEqual(["Only here"])
  })
})

describe("a deletion that is not the one of the account kept here", () => {
  const DELETED = {
    status: "error",
    code: "ACCOUNT_DELETED",
    retryAfter: null,
  } as const

  /**
   * Our server lost the account of this page. The student started again on a
   * phone, and deletes that new account when `isDeleted`.
   */
  const openAfterRestart = async (keep: boolean, isDeleted: boolean) => {
    world.model.backUp()
    const page = await openJoined("A", { keep })
    await page.note("Réseaux", "Only here")
    expect(world.model.restore(0)).toBe(true)
    await page.client.syncNow()
    expect(page.status()).toBe("notStarted")
    await openOtherDevice("A")
    if (isDeleted) world.model.deleteAccount(personOf("A"))
    return page
  }
  const expectNothingErased = async (page: Page, keep: boolean) => {
    expect(page.account.session.left.get()).toBeNull()
    expect(page.state().isSignedIn).toBe(true)
    expect(page.status()).toBe("notStarted")
    expect(page.notes()).toEqual(["Only here"])
    if (keep) expect(await readBrowserStorage()).toContain("Only here")
  }
  const expectStillSent = async (page: Page) => {
    world.refuse = () => null
    const step = await page.account.session.join()
    if (step.step === "ask") await page.client.answerJoin("add")
    await vi.waitFor(() => expect(notesOf("A")).toEqual(["Only here"]), soon)
  }

  it.each([true, false])(
    "erases nothing when the login is closed at a new start, box ticked: %s",
    async (keep) => {
      // Our server refuses this login from then on: the next one is another person.
      const page = await openAfterRestart(keep, true)
      const step = await page.account.session.join()
      expect(
        step.step === "ask" ? await page.client.answerJoin("add") : step,
      ).toEqual({ step: "failed", reason: "unavailable" })
      await expectNothingErased(page, keep)
    },
  )

  it.each(["sync", "matchCalendars"])(
    "erases nothing when the new account goes during the joining, at: %s",
    async (route) => {
      const page = await openAfterRestart(true, false)
      const { input, sync } = schoolCalendar("tc-ade", "M1 MIAGE")
      await page.actions.addCalendar(input, sync)
      world.refuse = (asked) => (asked === route ? DELETED : null)
      expect(await page.account.session.join()).toEqual({
        step: "failed",
        reason: "unavailable",
      })
      await expectNothingErased(page, true)
      await expectStillSent(page)
    },
  )

  it("removes what is kept here when it is the one of this page", async () => {
    const page = await openJoined("A")
    await page.note("Réseaux", "Only here")
    world.model.deleteAccount(personOf("A"))
    await page.client.syncNow()
    expect(page.account.session.left.get()).toMatchObject({
      because: "deleted",
    })
    expect(await readBrowserStorage()).not.toContain("Only here")
  })
})

describe("the end of a session", () => {
  it("keeps the edits, and who to sign in again", async () => {
    const page = await openJoined("A")
    server.session = null
    await page.note("Réseaux", "Kept for later")
    await page.client.syncNow()
    await vi.waitFor(() => expect(page.status()).toBe("sessionEnded"), soon)
    expect(page.account.session.identity).toEqual(identityOf("A"))
    expect(page.notes()).toEqual(["Kept for later"])
    await page.close()

    // Without network too.
    server.isOnline = false
    const offline = await openPage()
    expect(offline.status()).toBe("sessionEnded")
    expect(offline.account.session.identity).toEqual(identityOf("A"))
    await offline.close()
    server.isOnline = true

    const again = await openJoined("A")
    await vi.waitFor(
      () => expect(notesOf("A")).toEqual(["Kept for later"]),
      soon,
    )
    expect(again.status()).toBe("upToDate")
  })

  it("resumes for the same student alone: the next one leaves nothing here", async () => {
    const page = await openJoined("A")
    server.session = null
    await page.note("Réseaux", "Kept for later")
    await page.client.syncNow()
    await vi.waitFor(() => expect(page.status()).toBe("sessionEnded"), soon)
    // Our server gives the long session to this person alone.
    const { searchParams } = new URL(
      page.account.session.signInAgainHref("google"),
      window.location.origin,
    )
    expect(searchParams.get("stay")).toBe(personOf("A"))
    await page.close()

    signInBrowser("B", false)
    const asked = await openPage("/app?signedIn=1")
    const question = asked.account.session.question.get()!
    expect(await question.remove(1)).toEqual({ status: "done" })
    await asked.close()
    const next = await openJoined("B", { keep: false })
    await next.note("Réseaux", "Written by the next one")
    const kept = await readBrowserStorage()
    expect(kept).not.toContain("Kept for later")
    expect(kept).not.toContain("Written by the next one")
  })

  it("is not a login server that is down", async () => {
    const page = await openJoined("A")
    await page.note("Réseaux", "x")
    world.refuse = () => ({ status: "none", isOffline: false })
    const { retryAfterMs } = await page.client.syncNow()
    expect(retryAfterMs).toBeGreaterThan(0)
    expect(page.status()).toBe("paused")
    expect(page.state().isSignedIn).toBe(true)
  })

  it("waits as long as our server asks", async () => {
    const page = await openJoined("A")
    await page.note("Réseaux", "x")
    world.refuse = () => ({
      status: "error",
      code: "TOO_MANY_REQUESTS",
      retryAfter: 60,
    })
    world.calls = []
    const { retryAfterMs } = await page.client.syncNow()
    expect(retryAfterMs).toBeGreaterThanOrEqual(60_000)
    expect(world.calls).toEqual(["sync"])
    world.refuse = () => null
    await page.client.syncNow()
    // A button asked before the time: nothing was sent.
    expect(world.calls).toEqual(["sync"])
  })
})

describe("signing out", () => {
  it("leaves nothing, and ends the session", async () => {
    const page = await openJoined("A")
    await page.note("Réseaux", "Of A")
    expect(await readBrowserStorage()).toContain("a@example.org")
    expect(await page.signOut()).toEqual({ step: "done" })
    expect(page.account.session.left.get()).toMatchObject({
      because: "signedOut",
      isCleaned: true,
    })
    expect(server.session).toBeNull()
    const stored = await readBrowserStorage()
    expect(stored).not.toContain("Of A")
    // Nor who it was: the address is kept only until then.
    expect(stored).not.toContain(personOf("A"))
    expect(stored).not.toContain("a@example.org")
    // It was sent first.
    expect(notesOf("A")).toEqual(["Of A"])
  })

  it("signs out of a cancelled sign-in when the browser opens no database", async () => {
    const before = await openPage()
    await before.note("Algo", "Of before")
    await before.close()
    const page = await signIn("A")
    expect(await page.account.session.join()).toMatchObject({ step: "ask" })
    const opening = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new Error("No database")
    })
    await cancel(page)
    expect(page.account.session.left.get()).toMatchObject({
      because: "signedOut",
      lost: 0,
    })
    opening.mockRestore()
    await page.close()
    // The next person is nobody, and has the calendar of before.
    const next = await openPage()
    const identity = next.found?.session.identity ?? null
    expect([identity, next.notes()]).toEqual([null, ["Of before"]])
  })

  it("is finished at the next opening when our server did not hear", async () => {
    const page = await openJoined("A")
    server.isOnline = false
    expect(await page.signOut()).toEqual({ step: "done" })
    expect(page.account.session.left.get()).toMatchObject({
      isCleaned: false,
      isRemovedHere: true,
    })
    await page.close()
    expect(server.session?.person).toBe("A")
    server.isOnline = true
    const next = await openPage()
    // The first request ended the session: nobody is signed in again.
    expect(server.session).toBeNull()
    expect(next.account.session.identity).toBeNull()
    expect(next.notes()).toEqual([])
  })

  it("puts back the calendar of before, after 'do not add'", async () => {
    const before = await openPage()
    await before.note("Réseaux", "Of before")
    await before.close()
    const page = await openJoined("A", { choice: "doNotAdd" })
    expect(page.notes()).toEqual([])
    expect(page.client.getState()).toMatchObject({ setAside: {} })
    expect(await page.account.session.readRest()).toMatchObject({
      hasBefore: true,
    })
    expect(await page.signOut("putBack")).toEqual({ step: "done" })
    // One more read finds an empty storage, and no error.
    await expect(page.client.listOffers()).resolves.toEqual([])
    await page.close()
    expect((await openPage()).notes()).toEqual(["Of before"])
    expect(notesOf("A")).toEqual([])
  })

  it("has nothing to put back after 'add'", async () => {
    const before = await openPage()
    await before.note("Réseaux", "Of before")
    await before.close()
    const page = await openJoined("A")
    expect(page.client.getState()).toMatchObject({ setAside: null })
  })

  it("has nothing to put back after 30 days", async () => {
    const before = await openPage()
    await before.note("Réseaux", "Of before")
    await before.close()
    const first = await openJoined("A", { choice: "doNotAdd" })
    await first.close()
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31 * DAY })
    const page = await openPage()
    await page.client.syncNow()
    expect(page.client.getState()).toMatchObject({ setAside: null })
  })
})

describe("whether the calendar of before returns by itself", () => {
  const holdCalendar = async () => {
    const before = await openPage()
    await before.note("Réseaux", "Of before")
    await before.close()
  }
  const read = async (page: Page) => {
    const { hasBefore, comesBack } = await page.account.session.readRest()
    return { hasBefore, comesBack }
  }
  /** What the student finds after the plain sign-out. */
  const notesAfter = async (page: Page) => {
    if ((await page.signOut()).step === "ask") await page.signOut()
    await page.close()
    return (await openPage()).notes()
  }
  const RETURNS = { hasBefore: true, comesBack: true }
  const ASKS = { hasBefore: true, comesBack: false }

  it.each([false, true])(
    "does after 'do not add', with an edit not sent: %s",
    async (isLosing) => {
      await holdCalendar()
      const page = await openJoined("A", { choice: "doNotAdd" })
      world.losesEdits = isLosing
      if (isLosing) await page.note("Algo", "Lost")
      expect(await read(page)).toEqual(RETURNS)
      world.losesEdits = false
      expect(await notesAfter(page)).toEqual(["Of before"])
    },
  )

  it.each([false, true])(
    "does with the box unticked, with an edit not sent: %s",
    async (isLosing) => {
      await holdCalendar()
      const page = await openJoined("A", { keep: false })
      world.losesEdits = isLosing
      if (isLosing) await page.note("Algo", "Lost")
      expect(await read(page)).toEqual(RETURNS)
      world.losesEdits = false
      expect(await notesAfter(page)).toEqual(["Of before"])
    },
  )

  it("has nothing to return with the box unticked in an empty browser", async () => {
    const page = await openJoined("A", { keep: false })
    expect(await read(page)).toEqual({ hasBefore: false, comesBack: false })
  })

  it.each([false, true])(
    "does not once it was added, with an edit not sent: %s",
    async (isLosing) => {
      await holdCalendar()
      const page = await openJoined("A")
      world.losesEdits = isLosing
      if (isLosing) await page.note("Algo", "Lost")
      expect(await read(page)).toEqual(ASKS)
      world.losesEdits = false
      expect(await notesAfter(page)).toEqual([])
    },
  )

  it("is not promised once it is too old to return", async () => {
    await holdCalendar()
    const page = await openJoined("A", { choice: "doNotAdd" })
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31 * DAY })
    expect((await read(page)).comesBack).toBe(false)
  })

  it.each([true, false])(
    "is not promised when the browser cannot read it, box ticked: %s",
    async (keep) => {
      await holdCalendar()
      const page = await openJoined("A", { keep, choice: "doNotAdd" })
      const opening = vi.spyOn(indexedDB, "open").mockImplementation(() => {
        throw new Error("No database")
      })
      // With the box ticked there can be something to put back: the button stays.
      expect(await read(page)).toEqual({ hasBefore: keep, comesBack: false })
      opening.mockRestore()
    },
  )
})

describe("the button of a page without the calendar", () => {
  it("leads to the question of the sign-out, once", async () => {
    const page = await openJoined("A")
    await page.close()
    const back = await openPage("/app?signOut=1")
    expect(back.account.session.arrival).toBe("signOut")
    expect(window.location.search).toBe("")
    expect(back.notes()).toEqual([])
    expect(await back.signOut()).toEqual({ step: "done" })
    await back.close()
    // Nobody is signed in any more.
    const last = await openPage("/app?signOut=1")
    expect(last.account.session.arrival).toBeNull()
  })
})

describe("a deletion", () => {
  it.each([true, false])("leaves nothing, box ticked: %s", async (keep) => {
    const page = await openJoined("A", { keep })
    await page.note("Réseaux", "Of A")
    const answer = await page.account.session.deleteAccount()
    expect(answer).toEqual({ apple: "skipped" })
    await page.client.accountDeleted()
    await page.account.session.end()
    expect(page.notes()).toEqual([])
    await page.close()
    const stored = await readBrowserStorage()
    expect(stored).not.toContain("Of A")
    expect(stored).not.toContain(personOf("A"))
    expect(world.model.readAccount(personOf("A"))).toMatchObject({
      answer: { status: "closed" },
    })
  })

  it("works while the sync is paused", async () => {
    const page = await openJoined("A")
    world.refuse = (route) =>
      route === "sync"
        ? { status: "error", code: "SYNC_PAUSED", retryAfter: null }
        : null
    await page.client.syncNow()
    expect(page.status()).toBe("paused")
    expect(await page.account.session.deleteAccount()).toEqual({
      apple: "skipped",
    })
  })

  it("says when nothing was deleted", async () => {
    const page = await openJoined("A")
    world.deletion = { status: "failed" }
    expect(await page.account.session.deleteAccount()).toBe("notDeleted")
    expect(page.state().isSignedIn).toBe(true)
  })

  it("does not say that nothing was deleted when nobody knows", async () => {
    const page = await openJoined("A")
    world.deletion = { status: "unknown" }
    await expect(page.account.session.deleteAccount()).rejects.toThrow()
  })

  it.each([
    ["a page of a proxy", new Response("<html>Sign in to the Wi-Fi</html>")],
    ["a deletion without a word on Apple", { status: "deleted" }],
    ["words of a proxy", { status: "ok" }],
    ["an account that our server does not find", { status: "none" }],
    ["a session that is over, or somebody else's", { status: "changed" }],
  ])("is not known after %s", async (_, answer) => {
    const page = await openJoined("A")
    world.deletion = answer as DeletionResult
    await expect(page.account.session.deleteAccount()).rejects.toThrow(
      "No clear answer",
    )
  })

  it("from another device empties this one, also without a session", async () => {
    const page = await openJoined("A")
    await page.note("Réseaux", "Of A")
    await page.client.syncNow()
    await page.close()
    deleteElsewhere("A")
    const next = await openPage()
    await vi.waitFor(
      () =>
        expect(next.account.session.left.get()).toMatchObject({
          because: "deleted",
          isCleaned: true,
        }),
      soon,
    )
    expect(await readBrowserStorage()).not.toContain("Of A")
  })
})

describe("Apple", () => {
  it("only confirms what our server says", async () => {
    const page = await openJoined("A")
    expect(page.account.session.appleHref).toContain("with=apple")
    await page.close()
    const refusedPage = await openPage("/app?appleConfirmed=1")
    expect(refusedPage.account.session.arrival).toBeNull()
    await refusedPage.close()
    world.isAppleConfirmed = true
    const confirmed = await openPage("/app?appleConfirmed=1")
    expect(confirmed.account.session.arrival).toBe("appleConfirmed")
    await confirmed.close()
    const failed = await openPage("/app?appleConfirmed=1&notice=failed")
    expect(failed.account.session.arrival).toBe("appleFailed")
  })
})
