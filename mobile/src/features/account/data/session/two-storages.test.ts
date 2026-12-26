/** @jest-environment ./jest/node-environment.js */
import { onlineManager } from "@tanstack/react-query"
import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { IDENTITIES } from "@timecalendar/client-core/sync/testing"

import { getString, setString, STORAGE_KEYS } from "@/storage"
import { SECURE_KEYS } from "@/storage/secure"
import { secureStoreMock } from "@/test-support/login-server"

import { eraseIdentity } from "./identity"
import { createPhoneSession, type PhoneSession } from "./phone-session"

// The name of a student is in one storage and the token in another, and a full phone can
// refuse any write of either. Here, students sign in, join and leave one after the other,
// each write is refused or not, and the app is killed at any moment. One rule: a token
// that is given, or that leaves, belongs to the name on the screen.

jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<typeof import("@/test-support/login-server")>(
      "@/test-support/login-server",
    ).secureStoreMock,
)
jest.mock("expo-crypto", () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}))
jest.mock("./login-settings", () => ({ getIssuer: () => "https://login.test" }))
jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

/** Asked at each write of the settings. */
const mockWrites = jest.fn(() => true)
jest.mock("@/storage", () => {
  const storage = jest.requireActual<typeof import("@/storage")>("@/storage")
  return {
    ...storage,
    setString: (key: string, value: string) => {
      if (!mockWrites()) throw new Error("The disk is full")
      storage.setString(key, value)
    },
    // MMKV answers false here, and throws nothing.
    remove: (key: string) => {
      if (mockWrites()) storage.remove(key)
    },
  }
})

const SEEDS = 2_000
const STEPS = 7

type Method = SignInIdentity["method"]
const METHODS: readonly Method[] = ["google", "apple", "email"]

/** The same numbers for the same seed. */
function createRandom(seed: number) {
  let value = seed
  return (count: number) => {
    value = (value + 0x6d2b79f5) | 0
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) % count
  }
}

const settle = async () => {
  for (let turn = 0; turn < 60; turn += 1) await Promise.resolve()
}

type Disk = {
  readonly secrets: ReadonlyMap<string, string>
  readonly name: string | undefined
}

/** Plays one phone. Returns what happened, to see that the hard moments were reached. */
async function play(seed: number): Promise<Set<string>> {
  const random = createRandom(seed)
  const seen = new Set<string>()
  const history: string[] = [`seed ${seed}`]
  let count = 0
  let fullness = 0
  let killAt = -1
  let killed: Disk | null = null

  /** What the app reads, and what is on the disk: Android keeps a refused write. */
  let secrets = new Map<string, string>()
  let written = new Map<string, string>()

  const readDisk = (): Disk => ({
    secrets: new Map(written),
    name: getString(STORAGE_KEYS.phoneSessionIdentity),
  })
  const beforeWrite = () => {
    if (killAt === 0) killed = readDisk()
    killAt -= 1
  }
  mockWrites.mockImplementation(() => {
    beforeWrite()
    return random(4) >= fullness
  })
  const write = async (edit: (items: Map<string, string>) => void) => {
    await Promise.resolve()
    beforeWrite()
    const answer = random(4) >= fullness ? "accepted" : "refused"
    if (answer === "accepted" || random(2) === 0) edit(secrets)
    if (answer === "accepted") written = new Map(secrets)
    else throw new Error("Secure storage: refused")
  }
  secureStoreMock.setItemAsync.mockImplementation((key, value) =>
    write((items) => items.set(key, value)),
  )
  secureStoreMock.deleteItemAsync.mockImplementation((key) =>
    write((items) => items.delete(key)),
  )
  let isReadable = true
  secureStoreMock.getItemAsync.mockImplementation(async (key) => {
    await Promise.resolve()
    if (!isReadable) throw new Error("Secure storage: cannot be read")
    return secrets.get(key) ?? null
  })

  let session: PhoneSession
  /** Kept here: the session takes an error of the network for no answer. */
  const mixed: string[] = []
  const check = (what: string, token: string) => {
    const state = session.getState()
    const owner = state.status === "signedIn" ? state.identity.method : "nobody"
    if (!token.includes(owner))
      mixed.push(`${what} "${token}" for ${owner}: ${history.join(", ")}`)
    seen.add(what)
  }
  jest.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
    const form = new URLSearchParams(init?.body as string)
    const old = form.get("refresh_token")!
    check("sent", old)
    count += 1
    const [method] = old.split(" ")
    const body = {
      access_token: `${method} access ${count}`,
      refresh_token: `${method} refresh ${count}`,
      expires_in: 300,
    }
    return Promise.resolve({
      status: 200,
      text: () => Promise.resolve(JSON.stringify(body)),
    } as Response)
  })

  /** Whether this app has already read the session. */
  let hasToken = false
  const takeToken = async () => {
    const asked = session.getAccessToken()
    await settle()
    const answer = await asked
    hasToken = answer.status === "token"
    if (answer.status === "token") check("given", answer.token)
    return answer
  }

  secrets = new Map()
  mockWrites.mockReturnValueOnce(true)
  eraseIdentity()
  session = createPhoneSession()

  for (let step = 0; step < STEPS; step += 1) {
    if (random(2) === 0) fullness = random(4)
    killAt = random(3) === 0 ? random(5) : -1
    isReadable = random(6) > 0
    const act = random(12)
    if (act < 7) {
      const method = METHODS[random(3)]!
      count += 1
      const tokens = {
        accessToken: `${method} access ${count}`,
        refreshToken: `${method} refresh ${count}`,
        idToken: null,
        expiresIn: 300,
      }
      const login = {
        issuer: "https://login.test",
        clientId: "app",
        refreshToken: tokens.refreshToken,
      }
      const before = session.getState()
      history.push(`${method} signs in`)
      const isKept = await session.save(login, IDENTITIES[method], tokens)
      const now = session.getState()
      seen.add(`signed in: ${isKept}`)
      if (isKept)
        expect(now).toEqual({
          status: "signedIn",
          identity: IDENTITIES[method],
        })
      // Without a token, it may be replaced before anybody had read it: sign in again.
      else if (hasToken) expect(now).toBe(before)
    } else if (act < 9) {
      history.push("joins")
      session.markJoined(session.getState())
    } else if (act === 9) {
      history.push("refreshes")
      const answer = await takeToken()
      if (answer.status === "token") {
        const asked = session.getAccessToken(answer.token)
        await settle()
        const next = await asked
        if (next.status === "token") check("given", next.token)
      }
    } else if (act === 10) {
      history.push("undoes")
      hasToken = false
      await session.undoSignIn()
    } else {
      history.push("signs out")
      hasToken = false
      await session.forget().catch(() => undefined)
      expect(session.getState()).toEqual({ status: "signedOut" })
    }
    await settle()
    // A token that is asked for also repairs what was refused: not each time.
    if (random(3) === 0) await takeToken()
    expect(mixed).toEqual([])

    if (killed || random(4) === 0) {
      const disk: Disk = killed ?? readDisk()
      history.push(killed ? "is killed" : "starts again")
      killed = null
      killAt = -1
      secrets = new Map(disk.secrets)
      written = new Map(disk.secrets)
      fullness = 0
      mockWrites.mockReturnValueOnce(true)
      if (disk.name === undefined) eraseIdentity()
      else setString(STORAGE_KEYS.phoneSessionIdentity, disk.name)
      session = createPhoneSession()
      hasToken = false
      seen.add(`starts ${session.getState().status}`)
      await takeToken()
    }
  }

  // There is a place again: whoever is on the screen has a token, or no name to show it.
  fullness = 0
  isReadable = true
  await settle()
  const end = await takeToken()
  expect(mixed).toEqual([])
  const isIn = session.getState().status === "signedIn"
  expect([history.join(", "), end.status]).toEqual([
    history.join(", "),
    isIn ? "token" : "none",
  ])
  if (isIn) expect(written.get(SECURE_KEYS.phoneSession)).toBeDefined()
  return seen
}

it("never uses the token of one student under the name of another", async () => {
  onlineManager.setOnline(true)
  const seen = new Set<string>()
  for (let seed = 1; seed <= SEEDS; seed += 1)
    for (const moment of await play(seed)) seen.add(moment)
  expect([...seen].sort()).toEqual([
    "given",
    "sent",
    "signed in: false",
    "signed in: true",
    "starts ended",
    "starts signedIn",
    "starts signedOut",
  ])
})
