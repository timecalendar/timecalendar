import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import type { SignOutList } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  NOT_IN_ACCOUNT,
  OFFERS,
  REFUSED,
  STATES,
  type StandInClient,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { BackHandler, StyleSheet, type TextStyle } from "react-native"

import { leaveData, removeData } from "@/features/account/data/leaving/leaving"
import { usePlatform } from "@/test-support/platform"
import {
  letSwipeGo,
  pressBack,
  setSheetFocused,
  startSwipe,
} from "@/test-support/sheet-navigation"
import { setSignInHere } from "@/test-support/sign-in-here"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { Colors } from "@/theme"

import { SignOutContent } from "./sign-out-content"

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(() => true),
    dismiss: jest.fn(),
    replace: jest.fn(),
  },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useNavigation: jest.requireActual("@/test-support/sheet-navigation")
    .mockUseNavigation,
}))
// What they do to the phone is tested beside them.
jest.mock("@/features/account/data/leaving/leaving", () => ({
  eraseEverything: jest.fn(),
  mustEraseAtStart: jest.fn(() => false),
  leaveData: jest.fn((ask: () => unknown) => ask()),
  removeData: jest.fn((ask: () => unknown) => ask()),
}))

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

const KEEP = "sign-out-keep"
const NEW_EDIT = { kind: "subject", record: "maths" } as const
const REMOVE = "sign-out-remove"
const ONE_REFUSED = {
  waiting: [],
  refused: NOT_IN_ACCOUNT.refused,
  count: 1,
}

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID))
  await settle()
}

async function open(scene: Partial<StandInScene> = {}) {
  const client = createStandInClient({ state: STATES.upToDate, ...scene })
  const view = await render(<SignOutContent client={client} />)
  return { client, view }
}
const left = (client: StandInClient) =>
  client.calls.filter(([name]) => name === "signOut" || name === "putBack")

beforeEach(() => {
  setSignInHere("léa")
  jest.clearAllMocks()
  jest.mocked(router.canDismiss).mockReturnValue(true)
  jest.spyOn(BackHandler, "addEventListener")
})
afterEach(() => stackToolbarMock.reset())

it("keeps the data in one tap, sends first, and erases nothing", async () => {
  const { client } = await open()
  await press(KEEP)
  expect(client.calls).toEqual([["prepareSignOut"], ["signOut", "keep"]])
  expect(leaveData).toHaveBeenCalledTimes(1)
  expect(removeData).not.toHaveBeenCalled()
  expect(router.dismiss).toHaveBeenCalledTimes(1)
})

it("removes the data in one tap when all of it is in the account", async () => {
  const { client } = await open()
  await press(REMOVE)
  expect(client.calls).toEqual([["prepareSignOut"], ["signOut", "remove"]])
  expect(removeData).toHaveBeenCalledTimes(1)
})

it("says what stays behind before it keeps, and does nothing without an answer", async () => {
  const { client } = await open({ notInAccount: NOT_IN_ACCOUNT })
  await press(KEEP)
  expect(
    screen.getByText(/^3 changes are not in your account yet/),
  ).toBeOnTheScreen()
  expect(left(client)).toEqual([])
  await press("sign-out-go-on")
  expect(left(client)).toEqual([["signOut", "keep"]])
})

it("asks before it removes, with one refused item and nothing waiting", async () => {
  const { client } = await open({
    state: STATES.itemsRefused,
    notInAccount: ONE_REFUSED,
    refused: REFUSED,
  })
  await press(REMOVE)
  expect(
    screen.getByText(
      "1 change is not in your account. If you continue, it will be lost.",
    ),
  ).toBeOnTheScreen()
  expect(removeData).not.toHaveBeenCalled()
  expect(screen.queryByTestId("sign-out-retry")).toBeNull()

  await press("sign-out-view")
  expect(screen.getByText("Dentiste")).toBeOnTheScreen()
  await press("sign-out-refused-back")
  await press("sign-out-go-on")
  expect(left(client)).toEqual([["signOut", "remove"]])
})

it("asks again when an edit was made between the question and the answer", async () => {
  const { client } = await open({ notInAccount: NOT_IN_ACCOUNT })
  await press(REMOVE)
  await act(() =>
    client.show({
      notInAccount: {
        ...NOT_IN_ACCOUNT,
        waiting: [...NOT_IN_ACCOUNT.waiting, NEW_EDIT],
        count: 4,
      },
    }),
  )
  // Still the list that was read. The answer is about this one.
  expect(screen.getByText(/^3 changes/)).toBeOnTheScreen()

  await press("sign-out-go-on")
  expect(screen.getByText(/^4 changes are not in/)).toBeOnTheScreen()
  expect(client.getState().status).toBe("upToDate")
  expect(router.dismiss).not.toHaveBeenCalled()

  await press("sign-out-go-on")
  expect(client.getState().status).toBe("signedOut")
})

describe("the texts that a deletion threw away", () => {
  const [EVENT] = OFFERS

  it("keeps the data in one tap: they stay offered on this phone", async () => {
    const { client } = await open({ offers: OFFERS })
    await press(KEEP)
    expect(client.calls).toEqual([["prepareSignOut"], ["signOut", "keep"]])
    expect(await client.listOffers()).toEqual(OFFERS)
  })

  it("are not in the number of [Keep]", async () => {
    await open({ notInAccount: NOT_IN_ACCOUNT, offers: OFFERS })
    await press(KEEP)
    expect(
      screen.getByText(/^3 changes are not in your account yet/),
    ).toBeOnTheScreen()
  })

  it.each([
    ["remove", REMOVE, removeData, ["signOut", "remove"]],
    ["putBack", "sign-out-put-back", leaveData, ["putBack"]],
  ] as const)(
    "asks before %s ends them, and lists each one by name",
    async (_choice, button, leave, call) => {
      const { client } = await open({
        state: {
          ...STATES.upToDate,
          setAside: { savedAt: "2026-03-12T07:30:00Z" },
        },
        // The student had closed the line. The text can still come back.
        offers: OFFERS.map((offer) => ({ ...offer, closed: true })),
      })
      await press(button)
      expect(
        screen.getByText(/^2 changes are not in your account\./),
      ).toBeOnTheScreen()
      expect(leave).not.toHaveBeenCalled()
      expect(screen.queryByTestId("sign-out-retry")).toBeNull()

      await press("sign-out-view")
      expect(screen.getByText("Deleted texts")).toBeOnTheScreen()
      for (const { name } of OFFERS)
        expect(screen.getByText(name)).toBeOnTheScreen()
      await press("sign-out-refused-back")
      await press("sign-out-go-on")
      expect(left(client)).toEqual([call])
    },
  )

  it("lists a deleted event with its tasks as one item", async () => {
    expect(EVENT!.tasks).not.toEqual([])
    await open({ offers: [EVENT!] })
    await press(REMOVE)
    expect(screen.getByText(/^1 change is not in/)).toBeOnTheScreen()
    await press("sign-out-view")
    expect(
      screen
        .getAllByTestId(/^sign-out-(offered|refused)-[0-9a-f]{8}-/)
        .map(({ props }) => props["testID"]),
    ).toEqual([`sign-out-offered-${EVENT!.record}`])
    expect(screen.getByText("Dentiste")).toBeOnTheScreen()
  })

  it("shows as many rows as the number says, with an item in both lists", async () => {
    const [refused] = REFUSED
    await open({
      state: STATES.itemsRefused,
      notInAccount: ONE_REFUSED,
      refused: REFUSED,
      offers: [...OFFERS, { ...EVENT!, record: refused!.record }],
    })
    await press(REMOVE)
    expect(screen.getByText(/^3 changes are not in/)).toBeOnTheScreen()
    await press("sign-out-view")
    expect(
      screen.getAllByTestId(/^sign-out-(offered|refused)-[0-9a-f]{8}-/),
    ).toHaveLength(3)
  })

  it("sends again when something waits, whatever is offered", async () => {
    await open({ notInAccount: NOT_IN_ACCOUNT, offers: OFFERS })
    await press(REMOVE)
    expect(screen.getByText(/^5 changes are not in/)).toBeOnTheScreen()
    expect(screen.getByTestId("sign-out-retry")).toBeOnTheScreen()
    expect(screen.queryByTestId("sign-out-view")).toBeNull()
  })

  it("asks again when a sync brought one after the question", async () => {
    const { client } = await open({ offers: [EVENT!] })
    await press(REMOVE)
    await act(() => client.show({ offers: OFFERS }))
    await press("sign-out-go-on")
    expect(screen.getByText(/^2 changes are not in/)).toBeOnTheScreen()
    expect(client.getState().status).toBe("upToDate")
  })
})

describe("something was written after the question, and nothing new is lost", () => {
  it.each([
    ["a refused item", { notInAccount: ONE_REFUSED, refused: REFUSED }],
    [
      "an edit that waits, offline",
      { state: STATES.offline, notInAccount: NOT_IN_ACCOUNT },
    ],
    ["a text thrown away", { offers: OFFERS }],
  ] satisfies [string, Partial<StandInScene>][])(
    "asks once: %s",
    async (_name, scene) => {
      const { offers = [] }: Partial<StandInScene> = scene
      const { client } = await open(scene)
      await press(REMOVE)
      // The revision changes, as with a refresh of the timetable.
      await act(() => client.show({ offers }))
      await press("sign-out-go-on")
      expect(client.getState().status).toBe("signedOut")
      // The engine refused the old list, and erased with the one it gave.
      expect(left(client)).toEqual([
        ["signOut", "remove"],
        ["signOut", "remove"],
      ])
      expect(router.dismiss).toHaveBeenCalledTimes(1)
    },
  )

  // The engine answers "keep" with no question today. Its contract allows one.
  it.each([
    ["goes on with one more text thrown away", { offered: OFFERS }, null],
    [
      "asks about one more edit that waits",
      { waiting: [...NOT_IN_ACCOUNT.waiting, NEW_EDIT] },
      /^4 changes are not in your account yet/,
    ],
  ] satisfies [string, Partial<SignOutList>, RegExp | null][])(
    "[Keep] %s",
    async (_name, more, question) => {
      const { client } = await open({
        notInAccount: NOT_IN_ACCOUNT,
        offers: OFFERS.slice(1),
      })
      const list = await client.prepareSignOut()
      jest.spyOn(client, "signOut").mockResolvedValueOnce({
        step: "ask",
        list: { ...list, ...more, count: list.count + 1 },
      })
      await press(KEEP)
      await press("sign-out-go-on")
      if (question) expect(screen.getByText(question)).toBeOnTheScreen()
      expect(client.getState().status).toBe(question ? "upToDate" : "signedOut")
    },
  )

  it("stops after three tries when the phone writes at each one", async () => {
    const { client } = await open({ offers: OFFERS })
    const list = await client.prepareSignOut()
    let revision = 100
    const signOut = jest.spyOn(client, "signOut").mockImplementation(() =>
      Promise.resolve({
        step: "ask",
        list: { ...list, revision: ++revision },
      }),
    )
    await press(REMOVE)
    await press("sign-out-go-on")
    expect(signOut).toHaveBeenCalledTimes(3)
    expect(
      screen.getByText(/^Sign-out did not go through\. Your data is still/),
    ).toBeOnTheScreen()

    signOut.mockRestore()
    await press(REMOVE)
    await press("sign-out-go-on")
    expect(client.getState().status).toBe("signedOut")
  })

  it("asks once when one of the items has left meanwhile", async () => {
    const { client } = await open({ notInAccount: NOT_IN_ACCOUNT })
    await press(REMOVE)
    await act(() => client.show({ notInAccount: ONE_REFUSED }))
    await press("sign-out-go-on")
    expect(client.getState().status).toBe("signedOut")
  })
})

it("sends once more with [Try again], then goes on when nothing is left", async () => {
  const { client } = await open({ notInAccount: NOT_IN_ACCOUNT })
  await press(REMOVE)
  await act(() =>
    client.show({ notInAccount: { waiting: [], refused: [], count: 0 } }),
  )
  await press("sign-out-retry")
  expect(client.calls).toEqual([
    ["prepareSignOut"],
    ["prepareSignOut"],
    ["signOut", "remove"],
  ])
})

it("offers the copy set aside, and warns before it replaces the data", async () => {
  const { client } = await open({
    state: {
      ...STATES.upToDate,
      setAside: { savedAt: "2026-03-12T07:30:00Z" },
    },
    notInAccount: NOT_IN_ACCOUNT,
  })
  await press("sign-out-put-back")
  expect(screen.getByText(/they will be lost/)).toBeOnTheScreen()
  expect(left(client)).toEqual([])
  await press("sign-out-go-on")
  expect(left(client)).toEqual([["putBack"]])
  expect(leaveData).toHaveBeenCalledTimes(1)
  expect(removeData).not.toHaveBeenCalled()
})

it("offers no copy when there is none", async () => {
  await open()
  expect(screen.queryByTestId("sign-out-put-back")).toBeNull()
})

describe("closed while the changes are sent", () => {
  const NOTHING_LEFT = {
    waiting: [],
    refused: [],
    offered: [],
    count: 0,
    revision: 0,
  }

  /** [Remove] was pressed, and the answer comes when the test says so. */
  async function openSending() {
    const { client, view } = await open()
    let answer: (list: SignOutList) => void = () => undefined
    jest.spyOn(client, "prepareSignOut").mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    await press(REMOVE)
    expect(screen.getByTestId("sign-out-sending")).toBeOnTheScreen()
    const arrive = async () => {
      await act(async () => answer(NOTHING_LEFT))
      await settle()
    }
    return { client, view, arrive }
  }
  const expectNothingDone = (client: StandInClient) => {
    expect(removeData).not.toHaveBeenCalled()
    expect(client.calls).toEqual([])
    expect(client.getState().status).toBe("upToDate")
  }

  it("does nothing once it is gone", async () => {
    const { client, view, arrive } = await openSending()
    await view.unmount()
    await arrive()
    expectNothingDone(client)
  })

  // The sheet slides away for a moment, still mounted, and the answer comes then.
  it("does nothing after [Cancel], nor after a tap on the sheet that leaves", async () => {
    const { client, arrive } = await openSending()
    await press("toolbar-button-xmark")
    expect(router.dismiss).toHaveBeenCalledTimes(1)
    await arrive()
    expectNothingDone(client)

    const second = await open()
    await press("sign-out-cancel")
    await press(REMOVE)
    expectNothingDone(second.client)
  })

  it("does nothing after the back gesture of Android", async () => {
    const { client, arrive } = await openSending()
    expect(pressBack()).toBe(false)
    await arrive()
    expectNothingDone(client)
  })

  it("still works after the back gesture closed a screen that was above it", async () => {
    const { client, arrive } = await openSending()
    setSheetFocused(false)
    expect(pressBack()).toBe(false)
    setSheetFocused(true)
    await arrive()
    expect(client.calls).toEqual([["signOut", "remove"]])
  })

  it("waits while a swipe pulls the sheet down, and goes on only if it stays", async () => {
    const { client, arrive } = await openSending()
    startSwipe()
    await arrive()
    expectNothingDone(client)
    letSwipeGo()
    await settle()
    expect(client.calls).toEqual([["signOut", "remove"]])
  })

  it("does nothing when the swipe closes the sheet", async () => {
    const { client, view, arrive } = await openSending()
    startSwipe()
    await arrive()
    await view.unmount()
    await settle()
    expectNothingDone(client)
  })
})

describe("somebody else signs in while the sheet is open", () => {
  const openWarning = async () => {
    const { client } = await open({ notInAccount: NOT_IN_ACCOUNT })
    await press(REMOVE)
    expect(screen.getByTestId("sign-out-go-on")).toBeOnTheScreen()
    return client
  }
  const signInTom = async (client: StandInClient) => {
    setSignInHere("tom")
    await act(() => client.show({ state: STATES.joining }))
    await settle()
  }

  it("closes the warning, without a word", async () => {
    const client = await openWarning()
    await signInTom(client)
    expect(router.dismiss).toHaveBeenCalledTimes(1)
    expect(left(client)).toEqual([])
  })

  it("does nothing with a tap that comes before the sheet has closed", async () => {
    const client = await openWarning()
    setSignInHere("tom")
    await press("sign-out-go-on")
    expect(left(client)).toEqual([])
    expect(removeData).not.toHaveBeenCalled()
    expect(router.dismiss).toHaveBeenCalledTimes(1)
  })

  it("closes only once the sheet of the sign-in above it has closed", async () => {
    const client = await openWarning()
    setSheetFocused(false)
    await signInTom(client)
    expect(router.dismiss).not.toHaveBeenCalled()
    await act(() => setSheetFocused(true))
    expect(router.dismiss).toHaveBeenCalledTimes(1)
  })

  it("closes the choice when another copy took the place of the one it names", async () => {
    const setAside = { savedAt: "2026-03-12T07:30:00Z" }
    const { client } = await open({ state: { ...STATES.upToDate, setAside } })
    const later = { savedAt: "2026-04-12T07:30:00Z" }
    await act(() =>
      client.show({ state: { ...STATES.upToDate, setAside: later } }),
    )
    expect(router.dismiss).toHaveBeenCalledTimes(1)
  })
})

it("offers no way out once the removal has started", async () => {
  jest.mocked(removeData).mockReturnValueOnce(new Promise(() => undefined))
  await open()
  await press(REMOVE)
  expect(screen.getByTestId("sign-out-leaving")).toBeOnTheScreen()
  expect(screen.queryByTestId("sign-out-cancel")).toBeNull()
  expect(screen.getByTestId("toolbar-button-xmark")).toBeDisabled()
  expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
  expect(pressBack()).toBe(true)
  expect(router.dismiss).not.toHaveBeenCalled()
})

it("cancels with the button and changes nothing", async () => {
  const { client } = await open()
  await press("sign-out-cancel")
  expect(client.calls).toEqual([])
  expect(router.dismiss).toHaveBeenCalledTimes(1)
})

it("says that the data is still there when the sign-out fails", async () => {
  const { client } = await open()
  jest.spyOn(client, "signOut").mockRejectedValueOnce(new Error("disk full"))
  await press(REMOVE)
  expect(
    screen.getByText(
      "Sign-out did not go through. Your data is still on this phone. Try again.",
    ),
  ).toBeOnTheScreen()
  await press(REMOVE)
  expect(client.getState().status).toBe("signedOut")
})

it.each([STATES.signedOut, STATES.accountDeleted])(
  "closes at once when nobody is signed in: $status",
  async (state) => {
    jest.mocked(router.canDismiss).mockReturnValue(false)
    await open({ state })
    expect(router.replace).toHaveBeenCalledWith("/")
  },
)

describe.each(["ios", "android"] as const)(
  "the red of what is lost, %s",
  (os) => {
    usePlatform(os)
    afterEach(() => {
      mockScheme = "light"
    })
    const colorOf = (testID: string) =>
      StyleSheet.flatten(
        within(screen.getByTestId(testID)).getByText(/./).props
          .style as TextStyle,
      )?.color

    describe.each(["light", "dark"] as const)("%s", (scheme) => {
      beforeEach(() => {
        mockScheme = scheme
      })
      const colors = Colors[scheme]
      /** Android keeps the color that the button had. */
      const red = (android: "actionText" | "destructive") =>
        os === "ios" ? colors.destructiveAction : colors[android]

      it("paints what removes or replaces the data of the phone", async () => {
        await open({
          state: {
            ...STATES.upToDate,
            setAside: { savedAt: "2026-03-12T07:30:00Z" },
          },
          notInAccount: NOT_IN_ACCOUNT,
        })
        expect(colorOf(REMOVE)).toBe(red("actionText"))
        expect(colorOf("sign-out-put-back")).toBe(red("actionText"))
        expect(colorOf(KEEP)).toBe(colors.onPrimary)
        expect(colorOf("sign-out-cancel")).toBe(colors.actionText)
        await press(REMOVE)
        expect(colorOf("sign-out-go-on")).toBe(red("destructive"))
      })
    })
  },
)
