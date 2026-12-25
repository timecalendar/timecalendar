import {
  createStandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"

import { watchDeletedAccount } from "./deletion"
import { endPhoneSession } from "./phone-session"

jest.mock("./leaving", () => ({ leaveData: jest.fn() }))
jest.mock("./phone-session", () => ({
  endPhoneSession: jest.fn(() => Promise.resolve()),
}))

beforeEach(() => jest.clearAllMocks())

describe("an account deleted on another device", () => {
  it("signs this phone out once, and says so until the student closes it", () => {
    const client = createStandInClient({ state: STATES.upToDate })
    const stop = watchDeletedAccount(client)
    expect(endPhoneSession).not.toHaveBeenCalled()
    client.show({ state: STATES.accountDeleted })
    client.show({ refused: [] })
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
    expect(client.getState()).toEqual(STATES.accountDeleted)
    // Nothing else is asked: the data stays.
    expect(client.calls).toEqual([])
    stop()
  })

  it("does it at the start of a phone that comes back months later", () => {
    watchDeletedAccount(createStandInClient({ state: STATES.accountDeleted }))
    expect(endPhoneSession).toHaveBeenCalledTimes(1)
  })
})
