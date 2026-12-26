import { renderHook, waitFor } from "@testing-library/react-native"
import type { ClientConfiguration } from "@timecalendar/client-core/sync"

import { clientConfigurationControllerGetClientConfiguration } from "@/api/generated/client-configuration/client-configuration"
import { ApiError } from "@/api/mutator"
import { getString, remove, setString, STORAGE_KEYS } from "@/storage"
import { createTestQueryClient } from "@/test-support/query-client"

import { useIsAccountOffered } from "./use-is-account-offered"

jest.mock("expo-application", () => ({
  applicationId: "app.test",
  nativeApplicationVersion: "4.0.0",
  nativeBuildVersion: "1",
}))
jest.mock("@/api/generated/client-configuration/client-configuration", () => ({
  clientConfigurationControllerGetClientConfiguration: jest.fn(),
}))
const mockGetState = jest.fn()
jest.mock("./session", () => ({
  phoneSession: {
    subscribe: () => () => {},
    getState: () => mockGetState() as unknown,
  },
}))

const ask = jest.mocked(clientConfigurationControllerGetClientConfiguration)

const says = (
  offered: boolean,
  minimumVersion: string | null = null,
): ClientConfiguration => ({
  sync: { enabled: true, minimumVersion: null },
  signIn: { offered, minimumVersion },
  newAccounts: { enabled: true },
  repeat: { offered: false, minimumVersion: null },
})
const keep = (value: unknown) =>
  setString(STORAGE_KEYS.clientConfiguration, JSON.stringify(value))

const { wrapper, clear } = createTestQueryClient()
const show = () => renderHook(() => useIsAccountOffered(), { wrapper })

beforeEach(() => {
  clear()
  ask.mockReset()
  mockGetState.mockReturnValue({ status: "signedOut" })
  remove(STORAGE_KEYS.clientConfiguration)
})

it("waits for the first answer, then keeps it for the next start", async () => {
  let give = (_: ClientConfiguration) => {}
  ask.mockReturnValue(new Promise((resolve) => (give = resolve as typeof give)))
  const { result } = await show()
  expect(result.current).toBeNull()
  give(says(true))
  await waitFor(() => expect(result.current).toBe(true))
  const kept = getString(STORAGE_KEYS.clientConfiguration) ?? ""
  expect(JSON.parse(kept)).toEqual(says(true))
})

it("shows the last answer at once, without waiting for the new one", async () => {
  keep(says(true))
  ask.mockReturnValue(new Promise(() => {}))
  expect((await show()).result.current).toBe(true)
})

it.each([
  ["from this version", "4.0.0", true],
  ["from a later version", "4.1.0", false],
])("is offered %s", async (_name, minimum, isOffered) => {
  ask.mockResolvedValue(says(true, minimum) as never)
  const { result } = await show()
  await waitFor(() => expect(result.current).toBe(isOffered))
})

it.each([
  ["no network", () => Promise.reject(new TypeError("Network request failed"))],
  ["a server in trouble", () => Promise.reject(new ApiError(503, {}))],
  ["the page of a Wi-Fi", () => Promise.resolve("<html>" as never)],
])("is absent when the first answer is %s", async (_name, answer) => {
  ask.mockImplementation(answer)
  const { result } = await show()
  await waitFor(() => expect(result.current).toBe(false))
})

it.each([
  ["no network", () => Promise.reject(new TypeError("Network request failed"))],
  ["a server in trouble", () => Promise.reject(new ApiError(503, {}))],
  ["the page of a Wi-Fi", () => Promise.resolve("<html>" as never)],
])("keeps the last answer after %s", async (_name, answer) => {
  keep(says(true))
  ask.mockImplementation(answer)
  const { result } = await show()
  await waitFor(() => expect(ask).toHaveBeenCalled())
  await waitFor(() => expect(result.current).toBe(true))
  expect(JSON.parse(getString(STORAGE_KEYS.clientConfiguration)!)).toEqual(
    says(true),
  )
})

it("goes when the server takes it back", async () => {
  keep(says(true))
  ask.mockResolvedValue(says(false) as never)
  const { result } = await show()
  await waitFor(() => expect(result.current).toBe(false))
})

it.each(["signedIn", "ended"])(
  "stays for a student who is %s, whatever the server says",
  async (status) => {
    mockGetState.mockReturnValue({ status })
    ask.mockResolvedValue(says(false) as never)
    const { result } = await show()
    expect(result.current).toBe(true)
    await waitFor(() => expect(ask).toHaveBeenCalled())
    expect(result.current).toBe(true)
  },
)
