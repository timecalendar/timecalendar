import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type {
  FieldDifference,
  JoinStep,
  SignInIdentity,
} from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  DIFFERENCES,
  IDENTITIES,
  SHEETS,
  type StandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { Alert } from "react-native"

import { AccountProvider } from "@/features/account/data"
import { getJoining } from "@/features/account/data/joining"
import { SyncStoppedNotice } from "@/features/account/ui/trouble/sync-stopped"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { BASKET_RULE } from "@/test-support/weekly-series"

import { DifferencesContent } from "./differences-content"
import { JoiningContent } from "./joining-content"

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(() => true),
    dismiss: jest.fn(),
    dismissTo: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))
jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: () => false,
}))
const mockSync = jest.fn()
jest.mock("@/features/calendar/data", () => ({
  ...jest.requireActual("@/features/calendar/data/format"),
  useSyncCalendars: () => ({ sync: mockSync }),
}))

const mockRouter = jest.mocked(router)
const RESULT = { contents: SHEETS.full.inAccount, differences: DIFFERENCES }
const ASK = { step: "ask", sheet: SHEETS.empty } as const satisfies JoinStep
const COUNTS = "L3 Info, Anglais B2\n14 personal events, 22 tasks"

const namesOf = (client: StandInClient) => client.calls.map(([name]) => name)
const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))

/** Longer than a late touch may take. */
const later = () => new Promise<void>((resolve) => setTimeout(resolve, 900))

async function open({
  joinStep = ASK,
  identity = IDENTITIES.apple,
  endsFirstLaunch = false,
}: {
  joinStep?: JoinStep
  identity?: SignInIdentity | null
  endsFirstLaunch?: boolean
} = {}) {
  const client = createStandInClient({ joinStep, joinResult: RESULT })
  const view = await render(
    <JoiningContent
      client={client}
      identity={identity}
      endsFirstLaunch={endsFirstLaunch}
    />,
  )
  return { client, view }
}

const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)

/** The cross cancels, and leaving the data out is confirmed. */
async function choose(answer: string) {
  if (answer === "cancel")
    return fireEvent.press(screen.getByRole("button", { name: "Cancel" }))
  await fireEvent.press(
    screen.getAllByTestId(`joining-question-${answer}`).at(-1)!,
  )
  if (answer !== "do-not-add") return
  const buttons = alert.mock.lastCall![2]!
  await act(() =>
    buttons.find(({ style }) => style === "destructive")!.onPress!(),
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRouter.canDismiss.mockReturnValue(true)
  mockSync.mockResolvedValue({ status: "events-ready", metadata: "current" })
})
afterEach(() => stackToolbarMock.reset())

describe("before the answer", () => {
  it("only begins: it answers nothing and refreshes nothing", async () => {
    const { client } = await open()
    await settle()
    expect(screen.getByTestId("joining-question-hero-title")).toBeOnTheScreen()
    expect(client.calls).toEqual([["beginJoin", IDENTITIES.apple]])
    expect(mockSync).not.toHaveBeenCalled()
  })

  it("cancels with the cross, then closes once", async () => {
    const { client, view } = await open()
    await settle()
    await choose("cancel")
    await view.unmount()
    expect(namesOf(client)).toEqual(["beginJoin", "cancelJoin"])
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
    expect(mockSync).not.toHaveBeenCalled()
  })

  it("cancels with the cross while the account is read", async () => {
    const client = createStandInClient()
    jest.spyOn(client, "beginJoin").mockReturnValue(new Promise(() => {}))
    await render(<JoiningContent client={client} identity={IDENTITIES.apple} />)
    expect(screen.getByTestId("joining-wait")).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }))
    expect(namesOf(client)).toEqual(["cancelJoin"])
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
  })

  it("cancels when the sheet is swiped away", async () => {
    const { client, view } = await open()
    await settle()
    await view.unmount()
    expect(namesOf(client)).toEqual(["beginJoin", "cancelJoin"])
  })

  it("says that [Cancel] signs out a student who was signed in", async () => {
    await open({ identity: { ...IDENTITIES.apple, person: "" } })
    await settle()
    expect(
      screen.getByRole("button", {
        name: "Cancel. Nothing changes here and you will be signed out.",
      }),
    ).toBeOnTheScreen()
  })

  it.each([SHEETS.full, SHEETS.otherAccount])(
    "names what each side holds when there is data on both",
    async (sheet) => {
      const { client } = await open({ joinStep: { step: "ask", sheet } })
      await settle()
      expect(screen.getByTestId("joining-question-device")).toHaveTextContent(
        /L3 Info.*4 personal events, 7 tasks/,
      )
      expect(screen.getByTestId("joining-question-account")).toHaveTextContent(
        /L3 Info, Anglais B2.*14 personal events, 22 tasks/,
      )
      expect(namesOf(client)).toEqual(["beginJoin"])
    },
  )

  it.each([false, true])(
    "shows a calendar without a name, and can leave it out (another account: %s)",
    async (isFromOtherAccount) => {
      const sheet = {
        ...SHEETS.bothEmpty,
        isFromOtherAccount,
        onDevice: { ...SHEETS.bothEmpty.onDevice, calendars: [""] },
      }
      const { client } = await open({ joinStep: { step: "ask", sheet } })
      await settle()
      expect(
        screen.getByTestId("joining-question-hero-title"),
      ).toHaveTextContent(isFromOtherAccount ? /another account/ : /^Add/)
      expect(screen.getByTestId("joining-question-device")).toHaveTextContent(
        /My timetable/,
      )
      await choose("do-not-add")
      expect(client.calls.at(-1)).toEqual(["answerJoin", "doNotAdd"])
    },
  )

  it("closes when nobody is signed in", async () => {
    const { client } = await open({ identity: null })
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
    expect(client.calls).toEqual([])
  })
})

it("says what becomes of the data before it is left out", async () => {
  // The day of the phone: another one in some time zones.
  const day = new Date(SHEETS.replacesCopy.replaces!.savedAt).getDate()
  const { client } = await open({
    joinStep: { step: "ask", sheet: SHEETS.replacesCopy },
  })
  await settle()
  await fireEvent.press(screen.getByTestId("joining-question-do-not-add"))
  expect(alert.mock.lastCall![1]).toBe(
    `This data is set aside on this phone for 30 days, then erased. It replaces your data from before ${day} March, which is erased right away.`,
  )
  expect(namesOf(client)).toEqual(["beginJoin"])
})

it("explains an account that is empty, and lets the student try another", async () => {
  const { client } = await open()
  await settle()
  await fireEvent.press(screen.getByTestId("joining-question-had-one"))
  const [, text, buttons] = alert.mock.lastCall!
  expect(text).toMatch(/another sign-in method or address/)
  expect(namesOf(client)).toEqual(["beginJoin"])
  await act(() => buttons!.at(-1)!.onPress!())
  expect(namesOf(client)).toEqual(["beginJoin", "cancelJoin"])
})

describe("[Resume syncing], when another device started the account again", () => {
  it.each([
    ["add", SHEETS.empty, ["answerJoin", "add"]],
    ["do-not-add", SHEETS.empty, ["answerJoin", "doNotAdd"]],
    ["cancel", SHEETS.empty, ["cancelJoin"]],
    ["add", SHEETS.full, ["answerJoin", "add"]],
    ["cancel", SHEETS.full, ["cancelJoin"]],
  ])("does nothing before the answer: %s", async (button, sheet, call) => {
    const client = createStandInClient({
      state: STATES.notStarted,
      joinStep: { step: "ask", sheet },
      joinResult: RESULT,
    })
    const identity = IDENTITIES.apple
    const notice = await render(
      <AccountProvider
        value={{ client, identity, signIn: () => Promise.resolve("signedIn") }}
      >
        <SyncStoppedNotice state={STATES.notStarted} device="phone" />
      </AccountProvider>,
    )
    await fireEvent.press(screen.getByTestId("account-resume"))
    expect(mockRouter.push.mock.calls).toEqual([["/account/joining"]])
    expect(client.calls).toEqual([])
    await notice.unmount()

    await render(<JoiningContent client={client} identity={identity} />)
    await settle()
    expect(client.calls).toEqual([["beginJoin", identity]])
    expect(client.getState()).toEqual(STATES.notStarted)
    expect(mockSync).not.toHaveBeenCalled()

    await choose(button)
    await settle()
    expect(client.calls.slice(1)).toEqual([call])
  })
})

describe("a touch or a swipe during the last write, which arrives just after", () => {
  const nothing = SHEETS.bothEmpty.onDevice
  const SILENT: JoinStep = {
    step: "done",
    result: { contents: nothing, differences: [] },
  }
  const TOLD: JoinStep = { step: "done", result: RESULT }

  async function openThenEnd(end: JoinStep) {
    const client = createStandInClient()
    let finish = (_: JoinStep) => {}
    jest
      .spyOn(client, "beginJoin")
      .mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const view = await render(
      <JoiningContent client={client} identity={IDENTITIES.apple} />,
    )
    await act(() => finish(end))
    return { client, view }
  }

  it.each([
    ["silent", SILENT, "Cancel"],
    ["told", TOLD, "Close"],
  ])("keeps the end on the screen: %s", async (_, end, name) => {
    const { client } = await openThenEnd(end)
    await fireEvent.press(screen.getByRole("button", { name }))
    expect(screen.getByTestId("joining-end-hero-title")).toBeOnTheScreen()
    await act(later)
    expect(client.calls).toEqual([])
    expect(mockRouter.dismiss).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByRole("button", { name: "Close" }))
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
  })

  it.each(["touch", "swipe"])(
    "keeps the end when the app draws for a long time just after it: %s",
    async (gesture) => {
      const { view } = await openThenEnd(TOLD)
      const blockedUntil = performance.now() + 700
      while (performance.now() < blockedUntil);
      // Timers that ran out meanwhile go first, then the gesture.
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

      if (gesture === "touch") {
        await fireEvent.press(screen.getByRole("button", { name: "Close" }))
        expect(mockRouter.dismiss).not.toHaveBeenCalled()
      } else {
        await view.unmount()
        expect(mockRouter.push.mock.calls).toEqual([["/account/joining"]])
      }
    },
  )

  it.each([
    ["silent", SILENT],
    ["told", TOLD],
  ])("opens the sheet again on the end: %s", async (_, end) => {
    const { client, view } = await openThenEnd(end)
    await view.unmount()
    expect(mockRouter.push.mock.calls).toEqual([["/account/joining"]])
    expect(getJoining(client).getState()).toMatchObject({
      step: "done",
      isSilent: false,
    })
    expect(client.calls).toEqual([])
  })

  it("does not open again an end that was seen", async () => {
    const { client, view } = await openThenEnd(TOLD)
    await act(later)
    await view.unmount()
    expect(mockRouter.push).not.toHaveBeenCalled()
    expect(getJoining(client).getState().step).toBe("idle")
  })
})

describe("after the answer", () => {
  it("goes on when the sheet closes", async () => {
    const { client, view } = await open()
    await settle()
    jest.spyOn(client, "answerJoin").mockReturnValue(new Promise(() => {}))
    await fireEvent.press(screen.getByTestId("joining-question-add"))
    expect(screen.getByTestId("joining-wait")).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole("button", { name: "Close" }))
    await view.unmount()
    expect(namesOf(client)).toEqual(["beginJoin"])
    expect(getJoining(client).getState().step).toBe("answering")
  })

  it("counts only once the classes are here", async () => {
    let finish = (_: { status: string }) => {}
    mockSync.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { client } = await open()
    await settle()
    await choose("do-not-add")
    await settle()
    expect(client.calls[1]).toEqual(["answerJoin", "doNotAdd"])
    expect(screen.getByTestId("joining-end-loading")).toBeOnTheScreen()
    expect(screen.queryByText(COUNTS)).toBeNull()

    await act(() => finish({ status: "events-ready" }))
    expect(screen.getByText(COUNTS)).toBeOnTheScreen()
    expect(screen.queryByTestId("joining-end-loading")).toBeNull()
    expect(mockSync).toHaveBeenCalledTimes(1)
  })

  it("gives no count when the school does not answer", async () => {
    mockSync.mockResolvedValue({ status: "failed", reason: "remote-read" })
    await open({ joinStep: { step: "done", result: RESULT } })
    await settle()
    expect(screen.getByTestId("joining-end-hero-title")).toBeOnTheScreen()
    expect(screen.queryByText(COUNTS)).toBeNull()
    expect(screen.queryByTestId("joining-end-loading")).toBeNull()
  })

  it.each([
    [false, "dismiss"],
    [true, "dismissTo"],
  ] as const)(
    "leaves at the end (first launch: %s) with %s",
    async (endsFirstLaunch, method) => {
      await open({
        joinStep: { step: "done", result: RESULT },
        endsFirstLaunch,
      })
      await settle()
      await fireEvent.press(screen.getByTestId("joining-end-done"))
      expect(mockRouter[method]).toHaveBeenCalledTimes(1)
    },
  )

  it("opens the notifications in place of the sheet", async () => {
    await open({ joinStep: { step: "done", result: RESULT } })
    await settle()
    await fireEvent.press(screen.getByTestId("joining-end-notifications"))
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
    expect(mockRouter.push).toHaveBeenCalledWith("/notification-settings")
  })

  it("closes alone when there is nothing to tell", async () => {
    const contents = SHEETS.bothEmpty.onDevice
    await open({
      joinStep: { step: "done", result: { contents, differences: [] } },
    })
    await act(later)
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
    expect(mockSync).not.toHaveBeenCalled()
  })
})

it("closes when the student of its end leaves, also with the name kept", async () => {
  const { client } = await open()
  await act(() => getJoining(client).answer("add"))
  await settle()
  expect(screen.getByTestId("joining-end")).toBeOnTheScreen()
  await act(() => client.show({ state: STATES.sessionEnded }))
  expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
})

it("stays for the student whose sign-in takes the place of the end", async () => {
  const { client, view } = await open()
  await act(() => getJoining(client).answer("add"))
  await settle()
  await act(async () => {
    client.show({ state: STATES.joining })
    await view.rerender(
      <JoiningContent client={client} identity={IDENTITIES.google} />,
    )
  })
  await settle()
  expect(getJoining(client).getState()).toMatchObject({
    step: "ask",
    identity: IDENTITIES.google,
  })
  expect(mockRouter.dismiss).not.toHaveBeenCalled()
})

it("tries again after a failure, also when the session was dropped", async () => {
  const client = createStandInClient({
    joinStep: { step: "failed", reason: "noSpace" },
  })
  const view = await render(
    <JoiningContent client={client} identity={IDENTITIES.apple} />,
  )
  await settle()
  await view.rerender(<JoiningContent client={client} identity={null} />)
  expect(mockRouter.dismiss).not.toHaveBeenCalled()
  await fireEvent.press(screen.getByTestId("joining-failed-retry"))
  await settle()
  expect(client.calls).toEqual([
    ["beginJoin", IDENTITIES.apple],
    ["beginJoin", IDENTITIES.apple],
  ])
})

it("keeps the question when the session was dropped", async () => {
  const { view, client } = await open()
  await settle()
  await view.rerender(<JoiningContent client={client} identity={null} />)
  expect(screen.getByTestId("joining-question-hero-title")).toBeOnTheScreen()
})

describe("the list of differences", () => {
  it("shows both values of each field", async () => {
    const { client } = await open({
      joinStep: { step: "done", result: RESULT },
    })
    await settle()
    await fireEvent.press(screen.getByTestId("joining-end-compare"))
    expect(mockRouter.push).toHaveBeenCalledWith("/account/differences")

    await render(<DifferencesContent client={client} />)
    for (const text of [
      "On this phone: Algèbre",
      "In your account: Maths",
      "On this phone: Other colour (#C2410C)",
      "In your account: Other colour (#2F6FED)",
    ])
      expect(screen.getByText(text)).toBeOnTheScreen()
  })

  const HIDDEN = {
    kind: "dateMark",
    record: "mark",
    name: null,
    field: "hidden",
    onDevice: true,
    inAccount: false,
    date: {
      startsAt: null,
      question: "removed",
      onDevice: "removed",
      inAccount: "shown",
    },
  } as const
  const RULE = {
    kind: "personalEvent",
    record: "badminton",
    name: "Badminton",
    field: "repeat",
    onDevice: { pattern: "laterPattern" },
    inAccount: null,
  } as const
  const PART = {
    ...RULE,
    field: "partOf",
    onDevice: null,
    inAccount: { event: "3f0a", day: "2026-10-27" },
  } as const
  const openWith = async (...differences: readonly FieldDifference[]) => {
    const { client } = await open({
      joinStep: { step: "done", result: { ...RESULT, differences } },
    })
    await settle()
    await render(<DifferencesContent client={client} />)
  }

  it("names a date whose event is not there", async () => {
    await openWith(HIDDEN)
    expect(screen.getByText("Date of an event")).toBeOnTheScreen()
    expect(screen.getByText("Deleted date")).toBeOnTheScreen()
    expect(screen.getByText("On this phone: Yes")).toBeOnTheScreen()
  })

  it("says what each side did of a date, when they did two things", async () => {
    const date = {
      startsAt: new Date(2026, 9, 29, 18, 30).toISOString(),
      question: null,
      onDevice: "changed",
      inAccount: "removed",
    } as const
    await openWith({ ...HIDDEN, name: "Basket", date })
    expect(screen.getByText("Basket")).toBeOnTheScreen()
    expect(screen.getByText("Date: Thu, Oct 29, 2026")).toBeOnTheScreen()
    expect(screen.getByText("On this phone: Changed")).toBeOnTheScreen()
    expect(screen.getByText("In your account: Deleted")).toBeOnTheScreen()
  })

  it("says that dates can differ when each side has an event for one", async () => {
    const date = {
      startsAt: new Date(2026, 9, 29, 18, 30).toISOString(),
      question: "changed",
      onDevice: "changed",
      inAccount: "changed",
    } as const
    await openWith({ ...HIDDEN, name: "Basket", date })
    expect(
      screen.getByText("Changed date: Thu, Oct 29, 2026"),
    ).toBeOnTheScreen()
    expect(screen.getByText(/may be extra or missing/)).toBeOnTheScreen()
    expect(screen.queryByText(/On this phone: /)).toBeNull()
  })

  it.each([
    ["with the series it comes from", [PART]],
    ["alone", []],
  ])(
    "says that dates can differ when two rules read the same, %s",
    async (_, more) => {
      const inAccount = { ...BASKET_RULE, shift: 1 }
      await openWith({ ...RULE, onDevice: BASKET_RULE, inAccount }, ...more)
      expect(screen.getAllByText("Repeat")).toHaveLength(1)
      expect(screen.getAllByText(/may be extra or missing/)).toHaveLength(1)
      expect(screen.queryByText(/Every Thursday/)).toBeNull()
    },
  )

  it("says once what it has no words for", async () => {
    const later = { ...RULE, field: "ofALaterVersion" }
    await openWith(RULE, PART, later, { ...later, field: "ofALaterVersionToo" })
    expect(screen.getAllByText("Badminton")).toHaveLength(1)
    // The line of the rule tells the date that an event replaced too.
    expect(screen.getAllByText("Repeat")).toHaveLength(1)
    expect(
      screen.getByText(/This version does not support this repeat$/),
    ).toBeOnTheScreen()
    expect(screen.queryByText(/may be extra or missing/)).toBeNull()
    expect(screen.getAllByText("Other information")).toHaveLength(1)
    expect(screen.getAllByText(/Different$/)).toHaveLength(1)
  })

  it("leaves when it opens alone", async () => {
    mockRouter.canDismiss.mockReturnValue(false)
    await render(<DifferencesContent client={createStandInClient()} />)
    expect(mockRouter.replace).toHaveBeenCalledWith("/")
  })
})

describe("values that no copy will hold, before the answer", () => {
  const sheet = { ...SHEETS.replacesCopy, notKept: DIFFERENCES }
  const askNotKept = async () => {
    const opened = await open({ joinStep: { step: "ask", sheet } })
    await settle()
    return opened
  }

  it("opens the list, which leaves the question as it was", async () => {
    const { client } = await askNotKept()
    await fireEvent.press(screen.getByTestId("joining-question-compare"))
    expect(mockRouter.push.mock.calls).toEqual([["/account/differences"]])

    const page = await render(<DifferencesContent client={client} />)
    for (const text of [
      "2 subjects have a different name, colour or note here. Your account keeps its own.",
      "On this phone: Algèbre",
      "In your account: Maths",
    ])
      expect(screen.getByText(text)).toBeOnTheScreen()
    // Nothing was decided yet.
    expect(
      screen.queryByText("The values in your account were kept."),
    ).toBeNull()

    await fireEvent.press(screen.getByRole("button", { name: "Close" }))
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
    await page.unmount()
    expect(namesOf(client)).toEqual(["beginJoin"])
    expect(getJoining(client).getState()).toMatchObject({ step: "ask", sheet })
  })

  it.each([
    ["add", ["answerJoin", "add"]],
    ["do-not-add", ["answerJoin", "doNotAdd"]],
    ["cancel", ["cancelJoin"]],
  ])("answers %s after the list was read", async (button, call) => {
    const { client } = await askNotKept()
    const page = await render(<DifferencesContent client={client} />)
    await page.unmount()
    await render(<JoiningContent client={client} identity={IDENTITIES.apple} />)
    await settle()
    await choose(button)
    await settle()
    expect(client.calls.slice(1)).toEqual([call])
  })

  it("says what would be lost even when both sides hold nothing", async () => {
    await open({
      joinStep: {
        step: "ask",
        sheet: { ...SHEETS.bothEmpty, notKept: DIFFERENCES },
      },
    })
    await settle()
    expect(screen.getByTestId("joining-question-compare")).toBeOnTheScreen()
    expect(
      screen.getByRole("button", {
        name: "Continue. The different values on this phone are erased.",
      }),
    ).toBeOnTheScreen()
  })

  it.each([
    ["add", "add"],
    ["do-not-add", "doNotAdd"],
  ])("sends the same answers under other names: %s", async (button, choice) => {
    const { client } = await open({
      joinStep: {
        step: "ask",
        sheet: { ...sheet, added: SHEETS.bothEmpty.added },
      },
    })
    await settle()
    expect(screen.getByTestId("joining-question-hero-title")).toHaveTextContent(
      "Your account has other values",
    )
    await choose(button)
    await settle()
    expect(client.calls.at(-1)).toEqual(["answerJoin", choice])
  })

  it("closes the list when there is nothing to compare", async () => {
    const { client } = await open({
      joinStep: { step: "ask", sheet: SHEETS.full },
    })
    await settle()
    expect(screen.queryByTestId("joining-question-compare")).toBeNull()
    await render(<DifferencesContent client={client} />)
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1)
  })
})
