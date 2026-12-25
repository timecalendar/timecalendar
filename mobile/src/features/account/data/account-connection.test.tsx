/** @jest-environment ./jest/node-environment.js */
import { act, render } from "@testing-library/react-native"
import type { SyncClient } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { useEffect } from "react"
import { Text } from "react-native"

import { remove, STORAGE_KEYS } from "@/storage"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import {
  answerNext,
  asked,
  fetchMock,
  resetLoginServer,
} from "@/test-support/login-server"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { createTestQueryClient } from "@/test-support/query-client"
import { signIn as signInToAccount } from "@/test-support/sync-memory"

import { AccountConnection } from "./account-connection"
import { useAccount } from "./account-context"
import { getJoining } from "./joining"
import { useAccountServer, useSessionEndings } from "./leaving"
import { phoneSession, signIn } from "./session"
import { eraseIdentity } from "./session/identity"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }))
jest.mock("expo-notifications", () => ({
  AndroidImportance: {},
  SchedulableTriggerInputTypes: {},
}))
jest.mock("./configuration", () => ({ useConfigurationRefresh: jest.fn() }))
jest.mock("./session/ending", () => ({
  explainEnding: (client: { sessionEnded: () => Promise<void> }) => {
    void client.sessionEnded()
    return () => {}
  },
}))

const SESSION = {
  issuer: "http://localhost:37293/realms/timecalendar",
  clientId: "timecalendar-mobile",
  refreshToken: "refresh-1",
}
const TOKENS = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  idToken: null,
  expiresIn: 300,
}

let database: NodeExpoDatabase
let client: SyncClient
let server: ReturnType<typeof useAccountServer>

function Shown() {
  const { state, identity, ...account } = useAccount()
  const accountServer = useAccountServer()
  useSessionEndings()
  useEffect(() => {
    client = account.client
    server = accountServer
  }, [account.client, accountServer])
  return <Text>{`${state.status} ${identity?.method}`}</Text>
}

const show = () =>
  render(
    <AccountConnection>
      <Shown />
    </AccountConnection>,
    { wrapper: createTestQueryClient().wrapper },
  )

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(async () => {
  clearAppDatabase(database)
  eraseIdentity()
  await phoneSession.forget()
  resetLoginServer()
  jest.restoreAllMocks()
  jest.spyOn(globalThis, "fetch").mockImplementation(fetchMock)
  jest.mocked(router.push).mockClear()
})

it("follows the session of the phone", async () => {
  const view = await show()
  expect(view.getByText("signedOut undefined")).toBeOnTheScreen()

  await act(() => phoneSession.save(SESSION, IDENTITIES.google, TOKENS))
  // The account is not joined yet, whatever this phone held before.
  expect(view.getByText("joining google")).toBeOnTheScreen()

  await act(() => phoneSession.forget())
  expect(view.getByText("signedOut undefined")).toBeOnTheScreen()
  expect(router.push).not.toHaveBeenCalled()
})

it("is signed out again after [Cancel] at the question of joining", async () => {
  const view = await show()
  await act(() => phoneSession.save(SESSION, IDENTITIES.google, TOKENS))
  answerNext({ status: 200, body: "" })
  await act(async () => {
    const joining = getJoining(client)
    joining.begin(IDENTITIES.google)
    joining.leave()
  })
  expect(view.getByText("signedOut undefined")).toBeOnTheScreen()
  expect(await phoneSession.read()).toBeNull()
  // The login server is told, so the session does not stay open for a year.
  expect(asked).toEqual([
    {
      url: `${SESSION.issuer}/protocol/openid-connect/revoke`,
      form: {
        client_id: SESSION.clientId,
        token: "refresh-1",
        token_type_hint: "refresh_token",
      },
    },
  ])
})

it("forgets the session of an account that was deleted, and still says so", async () => {
  const view = await show()
  await signInToAccount()
  await act(() => phoneSession.save(SESSION, IDENTITIES.google, TOKENS))
  await act(() => phoneSession.markJoined(phoneSession.getState()))
  await act(() => client.accountDeleted())
  expect(view.getByText("accountDeleted undefined")).toBeOnTheScreen()
  expect(await phoneSession.read()).toBeNull()
})

it("gives leaving the page of Apple, and our server", async () => {
  await show()
  expect(server.confirmWithApple).toBe(signIn.confirmWithApple)
  // Nobody is signed in. Without a server it would be "NOT_OFFERED".
  expect(await server.signOutOthers()).toMatchObject({
    code: "ACCOUNT_NOT_STARTED",
  })
  expect(
    await server.deleteAccount({ account: "any", appleConfirmation: null }),
  ).toMatchObject({ code: "UNAUTHENTICATED" })
  expect(asked).toEqual([])
})

it.each([
  ["the first launch", true, { firstLaunch: "1" }],
  ["any other time", false, null],
])(
  "opens the question of joining after a sign-in, at %s",
  async (_n, first, params) => {
    if (first) remove(STORAGE_KEYS.firstLaunchOnboardingHandled)
    else
      jest
        .requireActual<typeof import("@/features/onboarding/store")>(
          "@/features/onboarding/store",
        )
        .markFirstLaunchOnboardingHandled()
    const status = jest
      .spyOn(signIn, "getStatus")
      .mockReturnValue({ method: null, result: "signedIn" })
    const clear = jest.spyOn(signIn, "clearResult")
    await show()
    expect(clear).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(router.push).toHaveBeenCalledWith(
      params ? { pathname: "/account/joining", params } : "/account/joining",
    )
    status.mockRestore()
  },
)
