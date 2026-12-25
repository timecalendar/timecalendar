import { act, fireEvent, render } from "@testing-library/react-native"
import type { SyncStatus } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { Text } from "react-native"

import { AccountProvider, useAccount } from "@/features/account/data"
import { stackToolbarMock } from "@/test-support/stack-toolbar"

import { AccountContent } from "./account-content"
import { accountPart, SIGNED_IN } from "./account-part"
import { ACCOUNT_PARTS } from "./account-parts"

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
}))

afterEach(() => stackToolbarMock.reset())

const ALWAYS_LAST = ["offeredTexts", "signOut", "otherDevices", "deleteAccount"]
const SIGNED_IN_FIRST = ["identity", "joiningDifferences"]
const RUNNING = [...SIGNED_IN_FIRST, "lastSync", ...ALWAYS_LAST]
const STOPPED = [...SIGNED_IN_FIRST, "syncStopped", "lastSync", ...ALWAYS_LAST]

it.each(
  Object.entries({
    signedOut: ["joiningFailed", "copySetAside", "signedOut", "offeredTexts"],
    joining: ["joiningFailed", "identity", "joining"],
    upToDate: RUNNING,
    waiting: RUNNING,
    offline: STOPPED,
    paused: STOPPED,
    sessionEnded: ["joiningFailed", ...STOPPED],
    updateRequired: STOPPED,
    notStarted: ["joiningFailed", ...STOPPED],
    itemsRefused: STOPPED,
    accountDeleted: [
      "accountDeleted",
      "joiningFailed",
      "copySetAside",
      "signedOut",
      "offeredTexts",
    ],
    // An old browser tab. A phone has one session only.
    otherAccount: [],
  } satisfies Record<SyncStatus, string[]>),
)("orders the parts shown when %s", (status, ids) => {
  const shown = ACCOUNT_PARTS.filter(({ states }) =>
    states.includes(status as SyncStatus),
  )
  expect(shown.map(({ id }) => id)).toEqual(ids)
})

it("counts as signed in every state that has the details of the sync", () => {
  const detailed = Object.values(STATES).filter((state) => "waiting" in state)
  expect(detailed.map(({ status }) => status).sort()).toEqual(
    [...SIGNED_IN].sort(),
  )
})

it("shows its title", async () => {
  await render(<AccountContent parts={[]} />)
  expect(stackToolbarMock.screenOptions.title).toBe("Account and sync")
})

it("lets the student leave in every signed-in state, and only there", async () => {
  const client = createStandInClient()
  const view = await render(
    <AccountProvider
      value={{ client, identity: IDENTITIES.google, signIn: jest.fn() }}
    >
      <AccountContent />
    </AccountProvider>,
  )
  const rows = ["account-sign-out", "account-sign-out-others", "account-delete"]
  for (const state of Object.values(STATES)) {
    await act(() => client.show({ state }))
    const isSignedIn = (SIGNED_IN as readonly SyncStatus[]).includes(
      state.status,
    )
    for (const row of rows)
      expect(view.queryAllByTestId(row)).toHaveLength(isSignedIn ? 1 : 0)
    expect(view.queryAllByTestId("account-deleted")).toHaveLength(
      state.status === "accountDeleted" ? 1 : 0,
    )
    expect(view.queryAllByTestId("account-joining")).toHaveLength(
      state.status === "joining" ? 1 : 0,
    )
  }

  await act(() => client.show({ state: STATES.paused }))
  await fireEvent.press(view.getByTestId("account-sign-out"))
  await fireEvent.press(view.getByTestId("account-delete"))
  expect(jest.mocked(router.push).mock.calls).toEqual([
    ["/account/sign-out"],
    ["/account/delete"],
  ])
})

it("gives each part its state and the account, and follows the client", async () => {
  function Waiting({ state }: { state: { waiting: number } }) {
    const { identity } = useAccount()
    return <Text>{`${identity?.address}: ${state.waiting}`}</Text>
  }
  const parts = [
    accountPart("out", ["signedOut"], () => <Text>signed out</Text>),
    accountPart("in", SIGNED_IN, Waiting),
  ]
  const client = createStandInClient()
  const view = await render(
    <AccountProvider
      value={{ client, identity: IDENTITIES.google, signIn: jest.fn() }}
    >
      <AccountContent parts={parts} />
    </AccountProvider>,
  )
  expect(view.getByText("signed out")).toBeOnTheScreen()

  await act(() => client.show({ state: STATES.waiting }))
  expect(view.queryByText("signed out")).toBeNull()
  expect(view.getByText("lea.m@example.fr: 3")).toBeOnTheScreen()
})

it("is signed out where nobody gives an account", async () => {
  function Status() {
    return <Text>{useAccount().state.status}</Text>
  }
  const view = await render(<Status />)
  expect(view.getByText("signedOut")).toBeOnTheScreen()
})
