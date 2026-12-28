import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type {
  NamedOffer,
  RefusedItem,
  SyncState,
} from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  OFFERS,
  REFUSED,
  type StandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import type { ReactElement } from "react"
import { AccessibilityInfo, Alert } from "react-native"

import { type AccountSession, AccountProvider } from "@/features/account/data"
import type { MarkedDay } from "@/features/personal-events/data"
import { getString, setString, STORAGE_KEYS } from "@/storage"
import { readTexts } from "@/test-support/read-texts"
import { setSignInHere } from "@/test-support/sign-in-here"
import { BASKET_RULE } from "@/test-support/weekly-series"

import { HomeAccountLines, useHomeAccountLines } from "./home-lines"
import { AccountItemNotice } from "./item-notice"
import { OfferedTextsList } from "./offered-texts"
import { RefusedContent } from "./refused-content"
import { type StoppedState, SyncStoppedNotice } from "./sync-stopped"

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

const mockMarkedDays = new Map<string, MarkedDay>()
jest.mock("@/features/personal-events/data", () => ({
  ...jest.requireActual<object>("@/features/personal-events/data"),
  useMarkedDays: () => mockMarkedDays,
}))

const mockPush = jest.mocked(router.push)
const signIn = jest.fn<
  ReturnType<AccountSession["signIn"]>,
  Parameters<AccountSession["signIn"]>
>()
const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
const alert = jest.spyOn(Alert, "alert")

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))

async function open(
  ui: ReactElement,
  client: StandInClient,
  identity: AccountSession["identity"] = IDENTITIES.google,
  session: Partial<AccountSession> = {},
) {
  const view = await render(
    <AccountProvider value={{ client, identity, signIn, ...session }}>
      {ui}
    </AccountProvider>,
  )
  await settle()
  return view
}

const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID))
  await settle()
}

beforeEach(() => {
  jest.clearAllMocks()
  setSignInHere(null)
  signIn.mockResolvedValue("signedIn")
})
// No state may use a pop-up.
afterEach(() => {
  if (alert.mock.calls.length > 0) throw new Error("A pop-up was opened")
})

function Stopped({ status }: { status: StoppedState["status"] }) {
  return <SyncStoppedNotice state={STATES[status]} device="phone" />
}

describe("when sync stops", () => {
  it.each(["apple", "google", "email"] as const)(
    "signs in again with the method used last time: %s",
    async (method) => {
      const client = createStandInClient({ state: STATES.sessionEnded })
      await open(<Stopped status="sessionEnded" />, client, IDENTITIES[method])
      await press("account-sign-in-again")
      expect(signIn.mock.calls).toEqual([[method]])
      expect(screen.queryByTestId("account-sign-in-again-problem")).toBeNull()
    },
  )

  it.each([
    ["offline", /No internet connection/],
    ["wrongClock", /Check your device.s date and time/],
    ["unavailable", /Sign-in is unavailable right now/],
    ["failed", /Your changes stay on this phone. Try again./],
  ] as const)(
    "says why signing in again ended with %s",
    async (result, text) => {
      const client = createStandInClient({ state: STATES.sessionEnded })
      await open(<Stopped status="sessionEnded" />, client, undefined, {
        signInStatus: { method: null, result },
      })
      expect(screen.getByText(text)).toBeOnTheScreen()
      expect(screen.queryByText(/continue without an account/)).toBeNull()
    },
  )

  it.each(["closed", "signedIn"] as const)(
    "says nothing more after %s",
    async (result) => {
      const client = createStandInClient({ state: STATES.sessionEnded })
      await open(<Stopped status="sessionEnded" />, client, undefined, {
        signInStatus: { method: null, result },
      })
      expect(screen.queryByTestId("account-sign-in-again-problem")).toBeNull()
    },
  )

  it("waits for the page of the sign-in, and forgets its result on leaving", async () => {
    const clearSignInResult = jest.fn()
    const client = createStandInClient({ state: STATES.sessionEnded })
    const view = await open(
      <Stopped status="sessionEnded" />,
      client,
      undefined,
      { signInStatus: { method: "google", result: null }, clearSignInResult },
    )
    expect(
      screen.getByTestId("account-sign-in-again").props.accessibilityState,
    ).toMatchObject({ busy: true })
    clearSignInResult.mockClear()
    await view.unmount()
    expect(clearSignInResult).toHaveBeenCalledTimes(1)
  })

  it("offers the three ways when the phone does not know the last one", async () => {
    const client = createStandInClient({ state: STATES.sessionEnded })
    await open(<Stopped status="sessionEnded" />, client, null, {
      signInStatus: { method: null, result: "offline" },
    })
    for (const method of ["apple", "google", "email"])
      expect(screen.getByTestId(`account-sign-in-${method}`)).toBeOnTheScreen()
    expect(screen.queryByTestId("account-sign-in-again")).toBeNull()
    // Said once, by the buttons.
    expect(screen.getAllByText(/No internet connection/)).toHaveLength(1)
  })

  it("puts the data back in an account that lost it, through the joining sheet", async () => {
    const client = createStandInClient({ state: STATES.notStarted })
    await open(<Stopped status="notStarted" />, client)
    await press("account-resume")
    expect(mockPush.mock.calls).toEqual([["/account/joining"]])
  })

  it.each(["offline", "paused", "updateRequired"] as const)(
    "has nothing to press when %s",
    async (status) => {
      const client = createStandInClient({ state: STATES[status] })
      await open(<Stopped status={status} />, client)
      expect(screen.queryAllByRole("button")).toEqual([])
    },
  )
})

const refusedFor = (
  reason: RefusedItem["refused"][number]["reason"],
  kind: RefusedItem["kind"] = "personalEvent",
): RefusedItem => ({
  kind,
  record: `${kind}-${reason}`,
  name: `${kind} ${reason}`,
  refused: [{ field: null, reason }],
})

describe("the refused items", () => {
  const withRefused = (refused: readonly RefusedItem[]) =>
    createStandInClient({
      state: { ...STATES.itemsRefused, refused: refused.length },
      refused,
    })

  it("does not call too long what is refused for another reason", async () => {
    await open(
      <Stopped status="itemsRefused" />,
      withRefused([...REFUSED, refusedFor("invalid")]),
    )
    expect(screen.getByText("2 items are not synced")).toBeOnTheScreen()
  })

  it.each([
    ["account_full", /^Your account is full\./],
    ["too_many_calendars", /^Your account already has 30 calendars\./],
    ["invalid", "Not synced. Edit it to try again."],
  ] as const)("says what to do about %s", async (reason, text) => {
    await open(<RefusedContent />, withRefused([refusedFor(reason)]))
    expect(screen.getByText(text)).toBeOnTheScreen()
  })

  it("does not ask the student to correct a calendar that our server does not take yet", async () => {
    const client = withRefused([refusedFor("unknown_kind", "calendar")])
    const view = await open(<Stopped status="itemsRefused" />, client)
    expect(screen.queryByTestId("account-refused")).toBeNull()
    await view.unmount()

    await open(<RefusedContent />, client)
    expect(screen.queryByText("calendar unknown_kind")).toBeNull()
  })

  it("opens each item where it is edited", async () => {
    const items = [
      refusedFor("too_long"),
      refusedFor("too_long", "task"),
      refusedFor("too_long", "subject"),
      refusedFor("too_long", "calendar"),
    ]
    await open(<RefusedContent />, withRefused(items))
    for (const { kind } of items)
      await press(`account-refused-${kind}-too_long`)
    expect(mockPush.mock.calls).toEqual([
      ["/personal-event-form?uid=personalEvent-too_long"],
      ["/tasks"],
      [
        {
          pathname: "/subject-editor",
          params: { key: "subject-too_long" },
        },
      ],
    ])
  })

  it("says so on the item itself, and on no other", async () => {
    const [item] = REFUSED
    const client = withRefused(REFUSED)
    const view = await open(
      <AccountItemNotice item={{ kind: "personalEvent", id: item!.record }} />,
      client,
    )
    expect(screen.getByText(/^Too long to sync/)).toBeOnTheScreen()
    await view.unmount()

    await open(
      <AccountItemNotice item={{ kind: "task", id: item!.record }} />,
      client,
    )
    expect(screen.queryByTestId("account-item-notice")).toBeNull()
  })

  describe("a date of an event, once the account is full", () => {
    const REMOVED: MarkedDay = {
      name: "Basket",
      isHidden: true,
      isReplaced: false,
      startsAt: new Date(2026, 10, 5, 18, 30),
    }
    // Nothing here sends its mark again, and another device can show other days.
    const ELSEWHERE =
      "Your account is full. This date may stay on your other devices."
    // Another change of it sends its event again, never its mark.
    const NOWHERE =
      "Your account is full. This date may stay different on your other devices."
    const HERE =
      "Your account is full. Delete other items, then edit this one to try again."
    afterEach(() => mockMarkedDays.clear())

    it.each<[string, MarkedDay | null, string[], string]>([
      [
        "deleted",
        REMOVED,
        ["Basket", "Deleted date: Thu, Nov 5, 2026"],
        ELSEWHERE,
      ],
      [
        "deleted, on a day that nothing gives",
        { ...REMOVED, startsAt: null },
        ["Basket", "Deleted date"],
        ELSEWHERE,
      ],
      ["of an event that is gone", null, ["Date of an event"], ELSEWHERE],
      [
        "changed",
        { ...REMOVED, isReplaced: true },
        ["Basket", "Changed date: Thu, Nov 5, 2026"],
        NOWHERE,
      ],
      // It shows again, and a change of it sends the mark.
      ["back", { ...REMOVED, isHidden: false }, ["Date of an event"], HERE],
    ])("says what to do about one %s", async (_, marked, names, text) => {
      const mark = { ...refusedFor("account_full", "dateMark"), name: "" }
      if (marked) mockMarkedDays.set(mark.record, marked)
      await open(<RefusedContent />, withRefused([mark]))
      for (const name of names) {
        expect(screen.getByText(name)).toBeOnTheScreen()
      }
      expect(screen.getByText(text)).toBeOnTheScreen()
    })
  })

  it("reads nothing while no item is refused", async () => {
    const client = createStandInClient({ state: STATES.upToDate })
    const listRefused = jest.spyOn(client, "listRefused")
    await open(
      <AccountItemNotice item={{ kind: "task", id: "task-1" }} />,
      client,
    )
    expect(listRefused).not.toHaveBeenCalled()
  })
})

const [EVENT, TASK] = OFFERS as [NamedOffer, NamedOffer]
const EVENT_REF = { kind: EVENT.kind, record: EVENT.record }

describe("the deleted texts, on the account screen", () => {
  it("writes out all that was typed, with the tasks", async () => {
    const offer: NamedOffer = {
      ...EVENT,
      fields: {
        ...EVENT.fields,
        time: {
          startsAt: new Date(2026, 2, 20, 10, 30).toISOString(),
          endsAt: new Date(2026, 2, 20, 11).toISOString(),
        },
        location: "Lyon",
        description: "Carte",
      },
    }
    await open(
      <OfferedTextsList device="phone" />,
      createStandInClient({ state: STATES.upToDate, offers: [offer] }),
    )
    expect(screen.getByText(/March 20th, 2026/)).toBeOnTheScreen()
    for (const text of ["Lyon", "Carte", "Task: Apporter la carte Vitale"])
      expect(screen.getByText(text)).toBeOnTheScreen()
  })

  it("says how a deleted event repeated", async () => {
    const repeat = BASKET_RULE
    await open(
      <OfferedTextsList device="phone" />,
      createStandInClient({
        state: STATES.upToDate,
        offers: [{ ...EVENT, fields: { ...EVENT.fields, repeat } }],
      }),
    )
    expect(
      screen.getByText("Every Thursday until Dec 17, 2026"),
    ).toBeOnTheScreen()
  })

  it("keeps an entry whose line was closed", async () => {
    await open(
      <OfferedTextsList />,
      createStandInClient({
        state: STATES.upToDate,
        offers: [{ ...EVENT, closed: true }],
      }),
    )
    await press(`account-offer-restore-${EVENT.record}`)
    expect(screen.queryByTestId("account-offers")).toBeNull()
  })

  it("names the text in the button, for a screen reader", async () => {
    await open(
      <OfferedTextsList />,
      createStandInClient({ state: STATES.upToDate, offers: OFFERS }),
    )
    for (const { name } of OFFERS)
      expect(
        screen.getByRole("button", { name: `Restore “${name}”` }),
      ).toBeOnTheScreen()
  })

  it("says it when a text cannot come back, and leaves it there to be read", async () => {
    const client = createStandInClient({
      state: STATES.upToDate,
      offers: [TASK],
    })
    // Its event is gone: the engine leaves the text.
    jest.spyOn(client, "restoreOffer").mockResolvedValue()
    await open(<OfferedTextsList />, client)
    await press(`account-offer-restore-${TASK.record}`)
    expect(screen.getByText(/could not be fully restored/)).toBeOnTheScreen()
    expect(screen.getByTestId(`account-offer-${TASK.record}`)).toBeOnTheScreen()
  })
})

function Home({ updatedText }: { updatedText?: string }) {
  return (
    <HomeAccountLines lines={useHomeAccountLines()} updatedText={updatedText} />
  )
}

const homeWith = (state: SyncState, offers: readonly NamedOffer[] = []) =>
  createStandInClient({ state, offers })

describe("the line of Home about the pause", () => {
  it.each(Object.values(STATES))(
    "shows only when the student must act: $status",
    async (state) => {
      await open(<Home />, homeWith(state))
      const isShown =
        state.status === "sessionEnded" || state.status === "updateRequired"
      expect(screen.queryAllByTestId("home-sync-paused")).toHaveLength(
        isShown ? 1 : 0,
      )
    },
  )

  it("is read as one sentence by a screen reader, and opens the account", async () => {
    await open(
      <Home updatedText="Updated 08:12" />,
      homeWith(STATES.sessionEnded),
    )
    expect(screen.getByText("Updated 08:12")).toBeOnTheScreen()
    expect(screen.getByText("Sync paused")).toBeOnTheScreen()
    const line = screen.getByRole("link", {
      name: "Updated 08:12. Sync paused",
    })
    expect(line.props["accessibilityHint"]).toBe("Opens Account and sync")
    await press("home-sync-paused")
    expect(mockPush.mock.calls).toEqual([["/account"]])
  })

  it("leaves by itself when sync resumes", async () => {
    const client = homeWith(STATES.sessionEnded)
    await open(<Home />, client)
    await act(() => client.show({ state: STATES.upToDate }))
    expect(screen.queryByTestId("home-sync-paused")).toBeNull()
  })
})

describe("the line of Home about an account deleted from another device", () => {
  const line = () => screen.queryByTestId("home-account-deleted")

  it("stays until it is closed, also after the app is opened again", async () => {
    const client = homeWith(STATES.accountDeleted, OFFERS)
    const view = await open(<Home />, client, null)
    expect(
      screen.getByText(
        "This account was deleted. Your data stays on this device.",
      ),
    ).toBeOnTheScreen()
    await view.unmount()

    const again = await open(<Home />, client, null)
    await press("home-account-deleted-close")
    expect(client.calls).toEqual([["closeAccountDeleted"]])
    expect(line()).toBeNull()
    await again.unmount()

    await open(<Home />, client, null)
    expect(line()).toBeNull()
  })

  it("is closed for the account screen too", async () => {
    const client = homeWith(STATES.accountDeleted)
    await open(<Home />, client, null)
    await press("home-account-deleted-close")
    expect(client.getState().status).toBe("signedOut")
  })

  it("takes away the word of a removal that did not happen", async () => {
    setString(STORAGE_KEYS.accountLeaving, "removing")
    await open(<Home />, homeWith(STATES.accountDeleted), null)
    await press("home-account-deleted-close")
    expect(getString(STORAGE_KEYS.accountLeaving)).toBeUndefined()
  })

  it("stays when the phone refuses to write", async () => {
    const client = homeWith(STATES.accountDeleted)
    jest
      .spyOn(client, "closeAccountDeleted")
      .mockRejectedValue(new Error("disk full"))
    await open(<Home />, client, null)
    await press("home-account-deleted-close")
    expect(line()).toBeOnTheScreen()
  })
})

describe("the line of Home about a deleted text", () => {
  const line = () => screen.queryByTestId("home-offered-text")

  it.each([
    [true, "“Dentiste” was deleted, but you had changed it on another device."],
    [false, "“Dentiste” was deleted on another device."],
  ])("has the sentence of the device: deletedHere %s", async (here, text) => {
    await open(
      <Home />,
      homeWith(STATES.upToDate, [{ ...EVENT, deletedHere: here }]),
    )
    expect(screen.getByText(text)).toBeOnTheScreen()
  })

  it("brings the text back once, even pressed twice", async () => {
    const client = homeWith(STATES.upToDate, [EVENT])
    const write = client.restoreOffer
    let finish = () => {}
    const slow = new Promise<void>((resolve) => (finish = resolve))
    jest.spyOn(client, "restoreOffer").mockImplementation(async (item) => {
      await slow
      await write(item)
    })
    await open(<Home />, client)
    await press("home-offered-text-restore")
    await press("home-offered-text-restore")
    finish()
    await settle()
    expect(client.restoreOffer).toHaveBeenCalledTimes(1)
    expect(client.calls).toEqual([["restoreOffer", EVENT_REF]])
    expect(line()).toBeNull()
    expect(announce).toHaveBeenCalledWith("“Dentiste” was restored.")
  })

  it("says nothing of it to a student who signed in meanwhile", async () => {
    setSignInHere("lea")
    const client = homeWith(STATES.upToDate, [EVENT])
    let finish = () => {}
    jest
      .spyOn(client, "restoreOffer")
      .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    await open(<Home />, client)
    await press("home-offered-text-restore")
    setSignInHere("tom")
    await act(() => client.show({ state: STATES.upToDate, offers: [] }))
    finish()
    await settle()
    expect(announce).not.toHaveBeenCalled()
  })

  it("closes for good, also after the app is opened again", async () => {
    const client = homeWith(STATES.upToDate, [EVENT])
    const view = await open(<Home />, client)
    await press("home-offered-text-close")
    expect(line()).toBeNull()
    await view.unmount()

    await open(<Home />, client)
    expect(line()).toBeNull()
  })

  it("stays until it is used or closed", async () => {
    const client = homeWith(STATES.upToDate, [EVENT])
    const view = await open(<Home />, client)
    await view.unmount()
    await open(<Home />, client)
    expect(line()).toBeOnTheScreen()
  })

  it("leaves by itself when another device brought the text back", async () => {
    const client = homeWith(STATES.upToDate, [EVENT])
    await open(<Home />, client)
    await act(() => client.show({ offers: [] }))
    await settle()
    expect(line()).toBeNull()
    expect(client.calls).toEqual([])
  })

  it("shows one text at a time, the oldest first", async () => {
    await open(<Home />, homeWith(STATES.upToDate, OFFERS))
    expect(screen.getByText(/Dentiste/)).toBeOnTheScreen()
    expect(screen.queryByText(/Rendre le TP/)).toBeNull()
    await press("home-offered-text-close")
    expect(screen.getByText(/Rendre le TP/)).toBeOnTheScreen()
  })

  it("sends to the account screen a text that cannot come back", async () => {
    const client = homeWith(STATES.upToDate, [TASK])
    jest.spyOn(client, "restoreOffer").mockResolvedValue()
    await open(<Home />, client)
    await press("home-offered-text-restore")
    expect(screen.getByText(/could not be fully restored/)).toBeOnTheScreen()
    await press("home-offered-text-view")
    expect(mockPush.mock.calls).toEqual([["/account"]])
    await press("home-offered-text-close")
    expect(line()).toBeNull()
  })

  it("says that the text is still there when the phone refuses to write", async () => {
    const client = homeWith(STATES.upToDate, [EVENT])
    const restore = jest.spyOn(client, "restoreOffer")
    restore.mockRejectedValueOnce(new Error("disk full"))
    await open(<Home />, client)
    await press("home-offered-text-restore")
    expect(screen.getByText(/Its text is still there/)).toBeOnTheScreen()
    await press("home-offered-text-restore")
    expect(line()).toBeNull()
  })

  it.each([STATES.signedOut, STATES.accountDeleted])(
    "is there without an account, on a phone that keeps its data: $status",
    async (state) => {
      await open(<Home />, homeWith(state, OFFERS), null)
      expect(screen.getByText(/Dentiste/)).toBeOnTheScreen()
      // Two lines at most: the message about the account, then one text.
      expect(
        screen
          .getAllByTestId(/^home-[a-z-]+$/)
          .map(({ props }) => props["testID"])
          .filter((id) => !/-(close|restore)$/.test(id)),
      ).toEqual(
        state.status === "accountDeleted"
          ? ["home-account-deleted", "home-offered-text"]
          : ["home-offered-text"],
      )
    },
  )

  it("says nothing else about the account when a signed-out phone offers a text", async () => {
    await open(<Home />, homeWith(STATES.signedOut, [EVENT]), null)
    const said = readTexts(screen.container)
    expect(said).toEqual([
      "“Dentiste” was deleted, but you had changed it on another device.",
      "Restore",
      "Close",
    ])
    expect(said.join(" ")).not.toMatch(/account|sign|sync/i)
  })

  it.each([STATES.signedOut, STATES.accountDeleted, STATES.upToDate])(
    "costs no other draw when there is none: $status",
    async (state) => {
      const client = homeWith(state)
      const listOffers = jest.spyOn(client, "listOffers")
      const lines = jest.fn()
      function CountedLines() {
        lines(useHomeAccountLines().offer)
        return null
      }
      await open(<CountedLines />, client, null)
      expect(listOffers).toHaveBeenCalledTimes(1)
      expect(lines.mock.calls).toEqual([[null]])
    },
  )

  it.each([STATES.joining, STATES.otherAccount])(
    "is absent, and reads nothing, when $status",
    async (state) => {
      const client = homeWith(state, OFFERS)
      const listOffers = jest.spyOn(client, "listOffers")
      await open(<Home />, client)
      expect(line()).toBeNull()
      expect(listOffers).not.toHaveBeenCalled()
    },
  )
})

describe("when the next student joins on this phone", () => {
  const OF_THE_NEXT: SyncState = {
    ...STATES.upToDate,
    supportCode: "9999-9999",
  }

  function DrawnNames({ drawn }: { drawn: (string | undefined)[] }) {
    drawn.push(useHomeAccountLines().offer?.name)
    return <OfferedTextsList />
  }

  it("never draws a text of the one before, with a first read that is late and fails", async () => {
    const drawn: (string | undefined)[] = []
    const client = homeWith(STATES.upToDate, [EVENT])
    await open(<DrawnNames drawn={drawn} />, client)
    expect(drawn.at(-1)).toBe("Dentiste")

    // "Keep", then a sign-in. No answer of the storage comes any more.
    await act(() => client.signOut("keep"))
    await settle()
    expect(drawn.at(-1)).toBe("Dentiste")
    const failures: (() => void)[] = []
    jest
      .spyOn(client, "listOffers")
      .mockImplementation(
        () =>
          new Promise((_resolve, reject) =>
            failures.push(() => reject(new Error("disk"))),
          ),
      )
    drawn.length = 0
    await act(() => client.show({ state: STATES.joining }))
    await act(() => client.show({ state: OF_THE_NEXT }))
    await settle()
    expect(failures).not.toEqual([])
    for (const fail of failures) fail()
    await settle()
    expect(screen.queryByText(/Dentiste/)).toBeNull()

    // Back to a state in which the text of the one before was read.
    await act(() => client.show({ state: STATES.signedOut }))
    await settle()
    expect(screen.queryByText(/Dentiste/)).toBeNull()
    expect([...new Set(drawn)]).toEqual([undefined])
  })

  it("does not use an answer that was asked before the change", async () => {
    const drawn: (string | undefined)[] = []
    const client = homeWith(STATES.upToDate)
    const answers: ((offers: readonly NamedOffer[]) => void)[] = []
    const late = () =>
      new Promise<readonly NamedOffer[]>((resolve) => answers.push(resolve))
    // One for Home, one for the account screen.
    jest
      .spyOn(client, "listOffers")
      .mockImplementationOnce(late)
      .mockImplementationOnce(late)
    await open(<DrawnNames drawn={drawn} />, client)
    await act(() => client.show({ state: OF_THE_NEXT }))
    expect(answers).toHaveLength(2)
    await act(async () => {
      for (const answer of answers) answer([EVENT])
    })
    await settle()
    expect([...new Set(drawn)]).toEqual([undefined])
    expect(screen.queryByTestId("account-offers")).toBeNull()
  })

  it("hides the items refused by the account before", async () => {
    const client = createStandInClient({
      state: STATES.itemsRefused,
      refused: REFUSED,
    })
    await open(<RefusedContent />, client)
    expect(screen.getByText("Dentiste")).toBeOnTheScreen()
    jest.spyOn(client, "listRefused").mockRejectedValue(new Error("disk"))
    await act(() =>
      client.show({
        state: { ...STATES.itemsRefused, supportCode: "9999-9999" },
      }),
    )
    await settle()
    expect(screen.queryByText("Dentiste")).toBeNull()
  })
})
