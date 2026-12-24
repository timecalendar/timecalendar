import type { JoinStep } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  SHEETS,
} from "@timecalendar/client-core/sync/testing"

import { isLegacyMigrationPending } from "@/features/legacy-migration"

import { createJoining } from "./joining"
import { endSessionWithoutAccount } from "./joining-session"
import { endPhoneSession } from "./leaving/phone-session"

jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
const mockDone: string[] = []
jest.mock("./leaving/phone-session", () => ({
  endPhoneSession: jest.fn(async () => {
    await Promise.resolve()
    mockDone.push("ended")
  }),
}))

const ASK = { step: "ask", sheet: SHEETS.full } as const satisfies JoinStep
const OFFLINE = { step: "failed", reason: "offline" } as const

const settle = () => new Promise((resolve) => setImmediate(resolve))

/** The sheet, just opened by a sign-in. */
function open(joinStep: JoinStep) {
  const client = createStandInClient({ joinStep })
  const joining = createJoining(client)
  endSessionWithoutAccount(joining, {
    showEndedAgain: () => mockDone.push("shown as before"),
  })
  joining.begin(IDENTITIES.google)
  return { client, joining }
}

beforeEach(() => {
  mockDone.length = 0
  jest.mocked(endPhoneSession).mockClear()
})

it("keeps the session while a failure is shown, for [Try again]", async () => {
  const { client, joining } = open(OFFLINE)
  await settle()
  expect(joining.getState()).toMatchObject(OFFLINE)

  client.show({ joinStep: ASK })
  joining.retry()
  await settle()
  expect(joining.getState().step).toBe("ask")
  expect(mockDone).toEqual([])
})

it("ends the session when the student closes the failure", async () => {
  const { joining } = open(OFFLINE)
  await settle()
  joining.leave()
  await settle()
  expect(mockDone).toEqual(["ended", "shown as before"])
})

it("ends the session when the closed failure waits for the data of the old app", async () => {
  jest.mocked(isLegacyMigrationPending).mockReturnValueOnce(true)
  const { joining } = open(ASK)
  joining.leave()
  await settle()
  expect(mockDone).toEqual(["ended", "shown as before"])
})

it.each([
  ["while the account is read", false],
  ["at the question", true],
])("ends the session after [Cancel] %s", async (_name, isAsked) => {
  const { joining } = open(ASK)
  if (isAsked) await settle()
  expect(joining.getState().step).toBe(isAsked ? "ask" : "reading")
  joining.leave()
  await settle()
  expect(mockDone).toEqual(["ended", "shown as before"])
})

it("keeps the session once the student has answered, also when the sheet closes early", async () => {
  const { joining } = open(ASK)
  await settle()
  joining.answer("add")
  joining.leave()
  await settle()
  expect(joining.getState().step).toBe("done")
  joining.leave()
  await settle()
  expect(mockDone).toEqual([])
})
