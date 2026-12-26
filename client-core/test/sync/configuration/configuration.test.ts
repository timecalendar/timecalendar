import { describe, expect, it } from "vitest"
import examples from "../../../examples/sync.json"
import {
  type AppIdentity,
  getOffer,
  keepConfiguration,
  readConfiguration,
} from "../../../src/sync/configuration"
import { type ClientConfiguration, getPerson } from "../../../src/sync/contract"

const OPEN: ClientConfiguration = {
  sync: { enabled: true, minimumVersion: null },
  signIn: { offered: true, minimumVersion: null },
  newAccounts: { enabled: true },
  repeat: { offered: true, minimumVersion: null },
}
const PAUSED: ClientConfiguration = {
  sync: { enabled: false, minimumVersion: "4.0.0" },
  signIn: { offered: false, minimumVersion: "4.1.0" },
  newAccounts: { enabled: false },
  repeat: { offered: false, minimumVersion: "4.2.0" },
}
const NO_REPEAT = { offered: false, minimumVersion: null }
const WEB: AppIdentity = { platform: "web" }
const phone = (version: string): AppIdentity => ({ platform: "phone", version })

describe("reading the configuration", () => {
  it.each([OPEN, PAUSED])("reads a whole answer", (configuration) => {
    expect(readConfiguration(configuration)).toEqual(configuration)
  })

  it("reads the examples of the contract", () => {
    const answers = examples.examples.filter(
      ({ route }) => route === "GET /v1/client-configuration",
    )
    expect(answers.length).toBeGreaterThan(0)
    for (const { answer } of answers)
      expect(readConfiguration(answer)).not.toBeNull()
  })

  it("ignores what a later server adds", () => {
    const later = {
      ...OPEN,
      sync: { ...OPEN.sync, speed: 2 },
      tomorrow: { enabled: true },
    }
    expect(readConfiguration(later)).toEqual(OPEN)
  })

  it.each<[string, unknown]>([
    ["nothing", undefined],
    ["null", null],
    ["a text", "<html>"],
    ["a list", []],
    ["an empty answer", {}],
    ["no sign-in", { sync: OPEN.sync, newAccounts: OPEN.newAccounts }],
    ["null in place of a part", { ...OPEN, sync: null }],
    ["a text for a switch", { ...OPEN, newAccounts: { enabled: "true" } }],
    ["no minimum version", { ...OPEN, sync: { enabled: true } }],
    [
      "a strange minimum version",
      { ...OPEN, signIn: { offered: true, minimumVersion: "latest" } },
    ],
    ["a number", { ...OPEN, sync: { enabled: true, minimumVersion: 4 } }],
  ])("does not read %s", (_name, answer) => {
    expect(readConfiguration(answer)).toBeNull()
  })

  // An older server says nothing about it, and an app may have kept such an answer.
  const { repeat: _repeat, ...BEFORE } = OPEN
  it.each<[string, unknown]>([
    ["nothing about it", BEFORE],
    ["null", { ...BEFORE, repeat: null }],
    ["a text", { ...BEFORE, repeat: "on" }],
    ["an empty part", { ...BEFORE, repeat: {} }],
    ["no minimum version", { ...BEFORE, repeat: { offered: true } }],
    [
      "a strange minimum version",
      { ...BEFORE, repeat: { offered: true, minimumVersion: "latest" } },
    ],
    [
      "a text for the switch",
      { ...BEFORE, repeat: { offered: "true", minimumVersion: null } },
    ],
  ])('does not offer "Répéter", and reads the rest: %s', (_name, answer) => {
    expect(readConfiguration(answer)).toEqual({ ...OPEN, repeat: NO_REPEAT })
    expect(keepConfiguration(answer, null)).toEqual({
      ...OPEN,
      repeat: NO_REPEAT,
    })
  })

  it('reads nothing when only "Répéter" can be read', () => {
    expect(readConfiguration({ repeat: OPEN.repeat })).toBeNull()
  })
})

describe("keeping the configuration", () => {
  it("replaces the last one", () => {
    expect(keepConfiguration(OPEN, PAUSED)).toEqual(PAUSED)
    expect(keepConfiguration(null, OPEN)).toEqual(OPEN)
  })

  it.each([null, undefined, "<html>", []])("stays after %j", (answer) => {
    expect(keepConfiguration(PAUSED, answer)).toEqual(PAUSED)
    expect(keepConfiguration(OPEN, answer)).toEqual(OPEN)
  })

  // An account keeps what it had, and "Répéter" is on or off as the server says.
  it.each([
    { repeat: PAUSED.repeat, offered: PAUSED.repeat },
    { repeat: OPEN.repeat, offered: OPEN.repeat },
    { repeat: "on", offered: NO_REPEAT },
    { offered: NO_REPEAT },
  ])("reads $repeat in an answer without an account", ({ repeat, offered }) => {
    for (const kept of [OPEN, PAUSED])
      expect(keepConfiguration(kept, { ...OPEN, sync: [], repeat })).toEqual({
        ...kept,
        repeat: offered,
      })
    expect(keepConfiguration(null, { sync: [], repeat })).toBeNull()
  })

  it("has none when it never had one, or lost it", () => {
    expect(keepConfiguration(null, null)).toBeNull()
    expect(keepConfiguration("damaged", null)).toBeNull()
  })
})

describe("what an app offers", () => {
  it.each([WEB, phone("4.0.0")])("hides sign-in without any answer", (app) => {
    expect(getOffer(null, app)).toEqual({
      signIn: false,
      newAccounts: false,
      sync: "on",
      repeat: false,
    })
  })

  it.each([WEB, phone("4.0.0"), phone("unknown")])(
    "offers everything without a limit",
    (app) => {
      expect(getOffer(OPEN, app)).toEqual({
        signIn: true,
        newAccounts: true,
        sync: "on",
        repeat: true,
      })
    },
  )

  it("offers nothing when everything is off", () => {
    expect(getOffer(PAUSED, phone("9.0.0"))).toEqual({
      signIn: false,
      newAccounts: false,
      sync: "paused",
      repeat: false,
    })
  })

  it("says paused before it asks for an update", () => {
    expect(getOffer(PAUSED, phone("3.0.0")).sync).toBe("paused")
  })

  // The same table as `versions.test.ts` of the server.
  it.each([
    ["4.0.0", "4.0.0", true],
    ["4.0.1", "4.0.0", true],
    ["4.0.0", "4.0.1", false],
    ["4.10.0", "4.9.0", true],
    ["10.0.0", "9.9.9", true],
    ["3.9.9", "4.0.0", false],
    ["4.1", "4.1.0", true],
    ["4.1.0", "4.1", true],
    ["4.1", "4.1.1", false],
    ["unknown", "4.0.0", false],
    ["", "4.0.0", false],
    ["4.0.0-beta", "3.0.0", false],
  ])("a phone in %s, from %s: %s", (version, minimumVersion, isAllowed) => {
    const limited: ClientConfiguration = {
      ...OPEN,
      sync: { enabled: true, minimumVersion },
      signIn: { offered: true, minimumVersion },
      repeat: { offered: true, minimumVersion },
    }
    expect(getOffer(limited, phone(version))).toEqual({
      signIn: isAllowed,
      newAccounts: true,
      sync: isAllowed ? "on" : "updateRequired",
      repeat: isAllowed,
    })
    expect(getOffer(limited, WEB)).toEqual(getOffer(OPEN, WEB))
  })

  it('offers "Répéter" apart from the account', () => {
    const offerOf = (
      account: ClientConfiguration,
      { repeat }: ClientConfiguration,
    ) => getOffer({ ...account, repeat }, phone("4.0.0"))
    expect(offerOf(PAUSED, OPEN)).toEqual({
      ...getOffer(PAUSED, phone("4.0.0")),
      repeat: true,
    })
    expect(offerOf(OPEN, PAUSED)).toEqual({
      ...getOffer(OPEN, phone("4.0.0")),
      repeat: false,
    })
  })
})

it("names a person as the server does", () => {
  // `account.controller.test.ts` of the server has the same.
  expect(
    getPerson("https://login.example.test/realms/timecalendar", "alice"),
  ).toBe("93d4672d30ea6cf8574828e307331124")
})
