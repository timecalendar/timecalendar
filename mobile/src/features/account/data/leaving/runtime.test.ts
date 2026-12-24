import { act, renderHook } from "@testing-library/react-native"
import {
  createStandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { createElement } from "react"
import { AppState, type AppStateStatus } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { AccountProvider } from "@/features/account/data/account-context"

import { endPhoneSession } from "./phone-session"
import { useSessionEndings } from "./runtime"
import { endSessions } from "./session-endings"

jest.mock("@/api/query-managers", () => ({ onOnlineRegained: jest.fn() }))
jest.mock("./leaving", () => ({ leaveData: jest.fn() }))
jest.mock("./phone-session", () => ({
  endPhoneSession: jest.fn(() => Promise.resolve()),
}))
jest.mock("./session-endings", () => ({ endSessions: jest.fn() }))

it("ends the sessions at the start, when the network is back, and on return", async () => {
  let online = () => undefined as void
  let changeState: (state: AppStateStatus) => void = () => undefined
  const stopOnline = jest.fn()
  const stopState = jest.fn()
  jest.mocked(onOnlineRegained).mockImplementation((listener) => {
    online = listener
    return stopOnline
  })
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    changeState = listener as typeof changeState
    return { remove: stopState } as never
  })

  const { unmount } = await renderHook(() => useSessionEndings())
  expect(endSessions).toHaveBeenCalledTimes(1)
  online()
  expect(endSessions).toHaveBeenCalledTimes(2)
  changeState("background")
  expect(endSessions).toHaveBeenCalledTimes(2)
  changeState("active")
  expect(endSessions).toHaveBeenCalledTimes(3)

  await act(() => unmount())
  expect(stopOnline).toHaveBeenCalledTimes(1)
  expect(stopState).toHaveBeenCalledTimes(1)
})

it("ends the session of an account that was deleted elsewhere", async () => {
  jest.mocked(onOnlineRegained).mockReturnValue(() => undefined)
  const client = createStandInClient({ state: STATES.upToDate })
  await renderHook(() => useSessionEndings(), {
    wrapper: ({ children }) =>
      createElement(
        AccountProvider,
        { value: { client, identity: null, signIn: jest.fn() } },
        children,
      ),
  })
  expect(endPhoneSession).not.toHaveBeenCalled()
  await act(() => client.show({ state: STATES.accountDeleted }))
  expect(endPhoneSession).toHaveBeenCalledTimes(1)
})
