import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type { JoinStep } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  SHEETS,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"

import { AccountProvider } from "@/features/account/data"
import { getJoining } from "@/features/account/data/joining"
import { AccountContent } from "@/features/account/ui/account-content"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

import { joiningFailedPart, joiningPart } from "./joining"

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))
jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: () => false,
}))

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))

/** The student answered, closed the sheet, and the client then says `end`. */
async function answerThenClose(end: JoinStep) {
  const client = createStandInClient({
    joinStep: { step: "ask", sheet: SHEETS.full },
  })
  const joining = getJoining(client)
  await render(
    <AccountProvider value={{ client, identity: null, signIn: jest.fn() }}>
      <AccountContent parts={[joiningFailedPart, joiningPart]} />
    </AccountProvider>,
  )
  joining.begin(IDENTITIES.apple)
  await settle()
  await act(() => client.show({ state: STATES.joining }))
  let finish = (_: JoinStep) => {}
  jest
    .spyOn(client, "answerJoin")
    .mockReturnValue(new Promise((resolve) => (finish = resolve)))
  await act(() => {
    joining.answer("add")
    joining.leave()
  })
  expect(screen.getByText("Your data is on its way")).toBeOnTheScreen()
  const state = end.step === "failed" ? STATES.signedOut : STATES.joining
  await act(() => {
    client.show({ state })
    finish(end)
  })
  return { client, joining }
}

beforeEach(() => jest.clearAllMocks())
afterEach(() => stackToolbarMock.reset())

describe("a failure after the sheet was closed", () => {
  const OFFLINE = { step: "failed", reason: "offline" } as const

  it("is told on the account screen until the student closes it", async () => {
    await answerThenClose(OFFLINE)
    expect(screen.getByText("You are offline.")).toBeOnTheScreen()
    expect(screen.getByText(/^Nothing changed/)).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole("button", { name: "Close" }))
    expect(screen.queryByTestId("account-joining-failed")).toBeNull()
    expect(router.push).not.toHaveBeenCalled()
  })

  it("opens the sheet when the student tries again", async () => {
    const { client } = await answerThenClose(OFFLINE)
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }))
    expect(screen.queryByTestId("account-joining-failed")).toBeNull()
    expect(router.push).toHaveBeenCalledWith("/account/joining")
    expect(client.calls.at(-1)).toEqual(["beginJoin", IDENTITIES.apple])
  })
})

it("names the question when it changed after the answer", async () => {
  await answerThenClose({ step: "ask", sheet: SHEETS.otherAccount })
  await fireEvent.press(
    screen.getByRole("button", {
      name: "Add this phone's data to your account?",
    }),
  )
  expect(router.push).toHaveBeenCalledWith("/account/joining")
})
