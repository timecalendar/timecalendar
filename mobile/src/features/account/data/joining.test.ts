import type { JoinResult, JoinStep } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  SHEETS,
  STATES,
} from "@timecalendar/client-core/sync/testing"

import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { recordUnknownError } from "@/firebase"

import { createJoining, getJoining } from "./joining"

jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const mockImportPending = jest.mocked(isLegacyMigrationPending)

const CONTENTS = SHEETS.full.inAccount
const DONE = {
  step: "done",
  result: { contents: CONTENTS, differences: [] },
} as const satisfies JoinStep
const ASK = { step: "ask", sheet: SHEETS.full } as const satisfies JoinStep

const ASKED = { ...ASK, identity: IDENTITIES.apple }

const settle = () => new Promise((resolve) => setImmediate(resolve))
const namesOf = (client: { calls: readonly (readonly unknown[])[] }) =>
  client.calls.map(([name]) => name)

function setUp(joinStep: JoinStep = ASK) {
  const client = createStandInClient({ joinStep, joinResult: DONE.result })
  return { client, joining: createJoining(client) }
}

beforeEach(() => {
  mockImportPending.mockReturnValue(false)
  jest.mocked(recordUnknownError).mockClear()
})

describe("before the answer", () => {
  it("asks the client to begin and nothing else", async () => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    expect(joining.getState()).toEqual({ step: "reading" })
    await settle()
    expect(joining.getState()).toEqual(ASKED)
    expect(client.calls).toEqual([["beginJoin", IDENTITIES.apple]])
  })

  it("begins once when the sheet opens again", async () => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.begin(IDENTITIES.apple)
    expect(namesOf(client)).toEqual(["beginJoin"])
  })

  it("waits for the data of the old app, and calls nobody", async () => {
    mockImportPending.mockReturnValue(true)
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    expect(joining.getState()).toEqual({
      step: "failed",
      reason: "importPending",
      isAfterClose: false,
    })
    expect(client.calls).toEqual([])

    mockImportPending.mockReturnValue(false)
    joining.retry()
    await settle()
    expect(joining.getState()).toEqual(ASKED)
  })
})

describe("[Cancel]", () => {
  it("cancels at the question, and never answers", async () => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.leave()
    joining.answer("add")
    await settle()
    expect(joining.getState()).toEqual({ step: "idle" })
    expect(namesOf(client)).toEqual(["beginJoin", "cancelJoin"])
  })

  it("cancels while the account is read, and ignores what comes after", async () => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    joining.leave()
    await settle()
    expect(joining.getState()).toEqual({ step: "idle" })
    expect(namesOf(client)).toEqual(["beginJoin", "cancelJoin"])
  })

  it("does not stop a joining that was answered", async () => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    joining.leave()
    expect(joining.getState()).toEqual({ step: "answering" })
    await settle()
    expect(joining.getState().step).toBe("done")
    expect(namesOf(client)).toEqual(["beginJoin", "answerJoin"])
  })

  it("keeps a failure while another sign-in is being kept", async () => {
    let isSigningIn = false
    const { client } = setUp({ step: "failed", reason: "unavailable" })
    const joining = createJoining(client, undefined, () => isSigningIn)
    joining.begin(IDENTITIES.apple)
    await settle()
    isSigningIn = true
    joining.leave()
    // The account screen has it, and closes it later.
    expect(joining.getState()).toMatchObject({
      step: "failed",
      isAfterClose: true,
    })
    isSigningIn = false
    joining.leave()
    expect(joining.getState()).toEqual({ step: "idle" })
  })

  it("reports a phone too full to forget the download", async () => {
    const { client, joining } = setUp()
    jest.spyOn(client, "cancelJoin").mockRejectedValue(new Error("full"))
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.leave()
    await settle()
    expect(joining.getState()).toEqual({ step: "idle" })
    expect(recordUnknownError).toHaveBeenCalledTimes(1)
  })
})

describe("the answer", () => {
  it.each(["add", "doNotAdd"] as const)("sends %s once", async (choice) => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer(choice)
    joining.answer("add")
    await settle()
    expect(client.calls.slice(1)).toEqual([["answerJoin", choice]])
    expect(joining.getState()).toEqual({
      ...DONE,
      isSilent: false,
      isAfterClose: false,
    })
  })

  it("shows the sheet again when the question changed meanwhile", async () => {
    const { client, joining } = setUp()
    const changed: JoinStep = { step: "ask", sheet: SHEETS.otherAccount }
    jest.spyOn(client, "answerJoin").mockResolvedValueOnce(changed)
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    await settle()
    expect(joining.getState()).toEqual({
      ...changed,
      identity: IDENTITIES.apple,
    })
  })
})

describe("the end", () => {
  it("says nothing when sync only resumed", async () => {
    const { client, joining } = setUp(DONE)
    client.show({ state: STATES.sessionEnded })
    joining.begin(IDENTITIES.apple)
    await settle()
    expect(joining.getState()).toEqual({
      ...DONE,
      isSilent: true,
      isAfterClose: false,
    })
  })

  it("is told when another student signed in after an ended session", async () => {
    const client = createStandInClient({
      state: STATES.sessionEnded,
      joinStep: DONE,
    })
    const joining = createJoining(client, () => Promise.resolve(false))
    joining.begin(IDENTITIES.apple)
    await settle()
    expect(joining.getState()).toEqual({
      ...DONE,
      isSilent: false,
      isAfterClose: false,
    })
  })

  it("is told when the phone cannot say who was here", async () => {
    const client = createStandInClient({
      state: STATES.sessionEnded,
      joinStep: DONE,
    })
    const joining = createJoining(client, () => Promise.reject(new Error("io")))
    joining.begin(IDENTITIES.apple)
    await settle()
    expect(joining.getState()).toEqual({
      ...DONE,
      isSilent: false,
      isAfterClose: false,
    })
  })

  it("says nothing when both sides are empty", async () => {
    const contents = SHEETS.bothEmpty.onDevice
    const { joining } = setUp({
      step: "done",
      result: { contents, differences: [] },
    })
    joining.begin(IDENTITIES.apple)
    await settle()
    expect(joining.getState()).toMatchObject({ step: "done", isSilent: true })
  })

  it("is told after a question, also when the session had ended", async () => {
    const { client, joining } = setUp()
    client.show({ state: STATES.sessionEnded })
    joining.begin(IDENTITIES.google)
    await settle()
    joining.answer("add")
    await settle()
    expect(joining.getState()).toEqual({
      ...DONE,
      isSilent: false,
      isAfterClose: false,
    })
  })
})

describe("a failure after the sheet was closed", () => {
  const OFFLINE = {
    step: "failed",
    reason: "offline",
  } as const satisfies JoinStep

  async function failAfterClose() {
    const { client, joining } = setUp()
    jest.spyOn(client, "answerJoin").mockResolvedValue(OFFLINE)
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    joining.leave()
    await settle()
    expect(joining.getState()).toEqual({ ...OFFLINE, isAfterClose: true })
    return { client, joining }
  }

  it("stays until the student closes it", async () => {
    const { joining } = await failAfterClose()
    joining.leave()
    expect(joining.getState()).toEqual({ step: "idle" })
  })

  it("goes when the student tries again, for the same person", async () => {
    const { client, joining } = await failAfterClose()
    joining.retry()
    expect(joining.getState()).toEqual({ step: "reading" })
    await settle()
    expect(joining.getState()).toEqual(ASKED)
    expect(client.calls.at(-1)).toEqual(["beginJoin", IDENTITIES.apple])
  })

  it("goes when somebody signs in again", async () => {
    const { client, joining } = await failAfterClose()
    joining.begin(IDENTITIES.google)
    await settle()
    expect(joining.getState()).toMatchObject({ identity: IDENTITIES.google })
    expect(client.calls.at(-1)).toEqual(["beginJoin", IDENTITIES.google])
  })

  it("is told by the sheet when the sheet was opened again", async () => {
    const { client, joining } = setUp()
    jest.spyOn(client, "answerJoin").mockResolvedValue(OFFLINE)
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    joining.leave()
    joining.begin(null)
    await settle()
    expect(joining.getState()).toEqual({ ...OFFLINE, isAfterClose: false })
  })
})

describe("an end that nobody closed", () => {
  async function endAfterClose() {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    joining.leave()
    await settle()
    expect(joining.getState().step).toBe("done")
    return { client, joining }
  }

  it("is still there when the sheet opens again", async () => {
    const { client, joining } = await endAfterClose()
    client.show({ state: STATES.upToDate })
    joining.begin({ ...IDENTITIES.apple })
    expect(joining.getState().step).toBe("done")
  })

  it("does not hide the question of the next sign-in", async () => {
    const { client, joining } = await endAfterClose()
    client.show({ state: STATES.signedOut })
    joining.begin(IDENTITIES.google)
    await settle()
    expect(joining.getState().step).toBe("ask")
  })
})

describe("values that differ, after the sheet was closed", () => {
  const DIFFERENT = {
    ...DONE.result,
    differences: [
      {
        kind: "subject",
        record: "maths",
        name: "Maths",
        field: "note",
        onDevice: "Room 3",
        inAccount: "Room 4",
      },
    ],
  } as const satisfies JoinResult

  it.each([
    ["wait until they are read", DIFFERENT, true],
    ["say nothing when there are none", DONE.result, false],
  ])("%s", async (_name, joinResult, isAfterClose) => {
    const client = createStandInClient({ joinStep: ASK, joinResult })
    const joining = createJoining(client)
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    joining.leave()
    await settle()
    expect(joining.getState()).toMatchObject({ step: "done", isAfterClose })
    // The sheet tells them when it opens again.
    joining.begin(null)
    expect(joining.getState()).toMatchObject({ isAfterClose: false })
    joining.leave()
    expect(joining.getState()).toEqual({ step: "idle" })
  })
})

describe("an end whose student has left", () => {
  it.each([
    "signedOut",
    "accountDeleted",
    "sessionEnded",
    "notStarted",
    "joining",
  ] as const)("is forgotten at once: %s", async (status) => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.answer("add")
    await settle()
    client.show({ state: STATES.upToDate })
    expect(joining.getState().step).toBe("done")
    client.show({ state: STATES[status] })
    expect(joining.getState()).toEqual({ step: "idle" })
  })

  it.each(["signedOut", "sessionEnded", "joining"] as const)(
    "is never shown when it comes after: %s",
    async (status) => {
      const { client, joining } = setUp()
      joining.begin(IDENTITIES.apple)
      await settle()
      let finish = (_: JoinStep) => {}
      jest
        .spyOn(client, "answerJoin")
        .mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
      joining.answer("add")
      client.show({ state: STATES.joining })
      client.show({ state: STATES.upToDate })
      client.show({ state: STATES[status] })
      finish(DONE)
      await settle()
      expect(joining.getState()).toEqual({ step: "idle" })
    },
  )
})

describe("somebody who signs in during the joining of the student before", () => {
  it.each(["reading", "ask", "answering"])(
    "has a joining of their own, begun at the step %s",
    async (step) => {
      const { client, joining } = setUp()
      let answer = (_: JoinStep) => {}
      const late = new Promise<JoinStep>((resolve) => (answer = resolve))
      const spy = jest.spyOn(
        client,
        step === "answering" ? "answerJoin" : "beginJoin",
      )
      if (step !== "ask") spy.mockReturnValueOnce(late)
      joining.begin(IDENTITIES.apple)
      await settle()
      if (step === "answering") joining.answer("add")
      expect(joining.getState().step).toBe(step)

      joining.begin(IDENTITIES.google)
      expect(joining.getState()).toEqual({ step: "reading" })
      answer(DONE)
      await settle()
      expect(joining.getState()).toEqual({
        ...ASK,
        identity: IDENTITIES.google,
      })
    },
  )

  it("is not the student who has just joined, whose sheet opens", async () => {
    const { client, joining } = setUp()
    joining.begin(IDENTITIES.apple)
    await settle()
    joining.begin({ ...IDENTITIES.apple, person: "" })
    expect(joining.getState()).toEqual(ASKED)
    expect(namesOf(client)).toEqual(["beginJoin"])
  })
})

it("turns an unexpected error into a failure that can be tried again", async () => {
  const { client, joining } = setUp()
  jest.spyOn(client, "beginJoin").mockRejectedValueOnce(new Error("boom"))
  joining.begin(IDENTITIES.apple)
  await settle()
  expect(joining.getState()).toEqual({
    step: "failed",
    reason: "unavailable",
    isAfterClose: false,
  })
  expect(recordUnknownError).toHaveBeenCalledTimes(1)
  joining.retry()
  await settle()
  expect(joining.getState()).toEqual(ASKED)
})

it("keeps one joining for each client", () => {
  const { client } = setUp()
  expect(getJoining(client)).toBe(getJoining(client))
  expect(getJoining(client)).not.toBe(getJoining(setUp().client))
})
