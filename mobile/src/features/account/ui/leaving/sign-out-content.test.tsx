import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type { SignOutList } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  NOT_IN_ACCOUNT,
  REFUSED,
  STATES,
  type StandInClient,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { BackHandler } from "react-native"

import { leaveData, removeData } from "@/features/account/data/leaving/leaving"
import {
  letSwipeGo,
  pressBack,
  setSheetFocused,
  startSwipe,
} from "@/test-support/sheet-navigation"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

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

const KEEP = "sign-out-keep"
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
    client.show({ notInAccount: { ...NOT_IN_ACCOUNT, count: 4 } }),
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
