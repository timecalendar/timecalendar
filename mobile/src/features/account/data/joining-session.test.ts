import { onlineManager } from "@tanstack/react-query"
import type { JoinStep } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  SHEETS,
} from "@timecalendar/client-core/sync/testing"
import { AppState } from "react-native"

import { isLegacyMigrationPending } from "@/features/legacy-migration"

import { createJoining } from "./joining"
import { endSessionWithoutAccount, resumeJoining } from "./joining-session"
import type { SessionState } from "./session"

jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))
const mockDone: string[] = []
jest.mock("./leaving/session-endings", () => ({
  endSessions: () => Promise.resolve(),
}))
jest.mock("./leaving/leaving", () => ({
  leaveData: async (ask: () => Promise<unknown>) => {
    await ask()
    mockDone.push("signed out")
  },
}))

const ASK = { step: "ask", sheet: SHEETS.full } as const satisfies JoinStep
const OFFLINE = { step: "failed", reason: "offline" } as const
const LEA = IDENTITIES.google
const JUST_IN: SessionState = { status: "signedIn", identity: LEA }
const JOINED: SessionState = {
  status: "signedIn",
  identity: { ...LEA, person: "" },
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

/** The sheet, just opened by a sign-in. */
function open(joinStep: JoinStep, state = JUST_IN) {
  const client = createStandInClient({ joinStep })
  const joining = createJoining(client)
  const session = {
    getState: () => state,
    undoSignIn: () => {
      mockDone.push("undone")
      return Promise.resolve()
    },
  }
  endSessionWithoutAccount(joining, session, client)
  joining.begin(LEA)
  return { client, joining }
}

beforeEach(() => {
  mockDone.length = 0
  onlineManager.setOnline(true)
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

it("undoes the sign-in when the student closes the failure", async () => {
  const { joining } = open(OFFLINE)
  await settle()
  joining.leave()
  await settle()
  expect(mockDone).toEqual(["undone"])
})

it("undoes it when the closed failure waits for the data of the old app", async () => {
  jest.mocked(isLegacyMigrationPending).mockReturnValueOnce(true)
  const { joining } = open(ASK)
  joining.leave()
  await settle()
  expect(mockDone).toEqual(["undone"])
})

it.each([
  ["while the account is read", false],
  ["at the question", true],
])("undoes it at once after [Cancel] %s", async (_name, isAsked) => {
  const { joining } = open(ASK)
  if (isAsked) await settle()
  expect(joining.getState().step).toBe(isAsked ? "ask" : "reading")
  expect(joining.cancel()).toBe(true)
  expect(mockDone).toEqual(["undone"])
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

describe("an account to start again, of a student who is signed in", () => {
  it("signs out with [Cancel] at the question, which says so", async () => {
    const { client, joining } = open(ASK, JOINED)
    await settle()
    joining.cancel()
    await settle()
    expect(client.calls).toContainEqual(["signOut", "keep"])
    expect(mockDone).toEqual(["signed out"])
  })

  it("changes nothing after a failure", async () => {
    const { joining } = open(OFFLINE, JOINED)
    await settle()
    joining.leave()
    await settle()
    expect(mockDone).toEqual([])
  })
})

describe("a joining that did not end", () => {
  const listeners = jest.spyOn(AppState, "addEventListener")
  let stop = () => {}
  afterEach(() => stop())

  function resume({
    joinStep = ASK as JoinStep,
    state = JUST_IN,
    retryAt = 0,
  } = {}) {
    const client = createStandInClient({ joinStep })
    const joining = createJoining(client)
    let until = retryAt
    stop = resumeJoining(
      joining,
      { getState: () => state },
      { getRetryAt: () => until },
    )
    const goBack = () => listeners.mock.calls.at(-1)?.[1]("active" as never)
    return { client, joining, goBack, allow: () => (until = 0) }
  }
  const begins = ({ calls }: { calls: readonly (readonly unknown[])[] }) =>
    calls.filter(([name]) => name === "beginJoin").length

  it("goes on when the app starts, and its question waits", async () => {
    const { client, joining, goBack } = resume()
    await settle()
    expect(joining.getState().step).toBe("ask")
    goBack()
    await settle()
    expect(begins(client)).toBe(1)
  })

  it("is tried again when the student returns, then with the network", async () => {
    const { client, joining, goBack } = resume({ joinStep: OFFLINE })
    await settle()
    expect(joining.getState()).toEqual({ ...OFFLINE, isAfterClose: true })
    goBack()
    await settle()
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await settle()
    expect(begins(client)).toBe(3)
  })

  it("waits as long as our server asks", async () => {
    const { client, goBack, allow } = resume({ retryAt: Date.now() + 60_000 })
    goBack()
    await settle()
    expect(begins(client)).toBe(0)
    allow()
    goBack()
    await settle()
    expect(begins(client)).toBe(1)
  })

  it.each([
    ["the account of somebody else", JUST_IN, "otherAccount"],
    ["a student who has joined", JOINED, "offline"],
  ] as const)("is not tried again for %s", async (_name, state, reason) => {
    const { client, goBack } = resume({
      state,
      joinStep: { step: "failed", reason },
    })
    await settle()
    const first = begins(client)
    goBack()
    await settle()
    expect(begins(client)).toBe(first)
  })

  it("leaves the failure of an open sheet to its button", async () => {
    const { client, joining, goBack } = resume({
      joinStep: OFFLINE,
      state: { status: "signedOut" },
    })
    joining.begin(LEA)
    await settle()
    joining.resume(LEA)
    goBack()
    await settle()
    expect(begins(client)).toBe(1)
  })
})
