import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type { JoinStep, SyncState } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  DIFFERENCES,
  IDENTITIES,
  SHEETS,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"

import { AccountProvider } from "@/features/account/data"
import { getJoining } from "@/features/account/data/joining"
import { AccountContent } from "@/features/account/ui/account-content"
import { DifferencesContent } from "@/features/account/ui/joining/differences-content"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

jest.mock("@/features/personal-events/data", () => ({
  ...jest.requireActual<object>("@/features/personal-events/data"),
  useReplacedDates: () => new Set(),
}))
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))
jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: () => false,
}))

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))

const signInButtons = () => screen.queryAllByTestId(/^account-sign-in-/)

/** The student answered, closed the sheet, and the client then says `end`. */
async function answerThenClose(
  end: JoinStep,
  after: SyncState = end.step === "failed" ? STATES.signedOut : STATES.joining,
) {
  const client = createStandInClient({
    joinStep: { step: "ask", sheet: SHEETS.empty },
  })
  const joining = getJoining(client)
  await render(
    <AccountProvider
      value={{ client, identity: IDENTITIES.apple, signIn: jest.fn() }}
    >
      <AccountContent />
    </AccountProvider>,
  )
  await act(() => joining.begin(IDENTITIES.apple))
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
  expect(signInButtons()).toEqual([])
  await act(() => {
    client.show({ state: after })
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
    // Signed out again: the screen asks who signs in, and the search above works.
    expect(signInButtons()).toHaveLength(3)
  })

  it("takes the place of the row while the joining is not over", async () => {
    await answerThenClose(OFFLINE, STATES.joining)
    expect(screen.getByText("You are offline.")).toBeOnTheScreen()
    expect(screen.queryByTestId("account-joining")).toBeNull()
    expect(signInButtons()).toEqual([])
  })

  it("opens the sheet when the student tries again", async () => {
    const { client } = await answerThenClose(OFFLINE)
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }))
    expect(screen.queryByTestId("account-joining-failed")).toBeNull()
    expect(router.push).toHaveBeenCalledWith("/account/joining")
    expect(client.calls.at(-1)).toEqual(["beginJoin", IDENTITIES.apple])
  })
})

it.each([SHEETS.notStarted, SHEETS.full])(
  "names what waits when it changed after the answer",
  async (sheet) => {
    await answerThenClose({ step: "ask", sheet })
    const name = "Add this phone's data to your account?"
    await fireEvent.press(screen.getByRole("button", { name }))
    expect(router.push).toHaveBeenCalledWith("/account/joining")
  },
)

it("names the question that is only about other values", async () => {
  await answerThenClose({
    step: "ask",
    sheet: {
      ...SHEETS.replacesCopy,
      added: SHEETS.bothEmpty.added,
      notKept: DIFFERENCES,
    },
  })
  const name = "Your account has other values"
  await fireEvent.press(screen.getByRole("button", { name }))
  expect(router.push).toHaveBeenCalledWith("/account/joining")
})

describe("values that differ, after the sheet was closed", () => {
  const difference = (record: string) =>
    ({
      kind: "subject",
      record,
      name: record,
      field: "note",
      onDevice: "Room 3",
      inAccount: "Room 4",
    }) as const
  const end = (...records: string[]): JoinStep => ({
    step: "done",
    result: {
      contents: SHEETS.full.inAccount,
      differences: records.map(difference),
    },
  })

  it("are said on the account screen until the page is read", async () => {
    const { client } = await answerThenClose(
      end("maths", "physics"),
      STATES.upToDate,
    )
    expect(
      screen.getByText(/^2 subjects had a different name, colour or note/),
    ).toBeOnTheScreen()
    await fireEvent.press(screen.getByRole("button", { name: "Compare" }))
    expect(router.push).toHaveBeenCalledWith("/account/differences")

    const page = await render(<DifferencesContent client={client} />)
    expect(screen.getAllByText(/Room 3$/)).toHaveLength(2)
    await page.unmount()
    expect(getJoining(client).getState()).toEqual({ step: "idle" })
  })

  it("say nothing when there are none", async () => {
    await answerThenClose(end(), STATES.upToDate)
    expect(screen.queryByTestId("account-joining-differences")).toBeNull()
  })
})
