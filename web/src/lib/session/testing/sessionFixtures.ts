import { vi } from "vitest"
import type { LoginServer, SignedIn } from "../loginServer.server"
import { createSessionStore, type SessionTokens } from "../sessionStore.server"
import type { SessionServices } from "../services.server"
import { createWebSessions } from "../webSessions.server"
import { fakeRedis } from "./fakeRedis"

export const SEALING_KEY = Buffer.alloc(32, 7).toString("base64")
export const ALICE = "a".repeat(32)
export const BOB = "b".repeat(32)
export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const START = Date.UTC(2027, 0, 11, 8)

/**
 * The session code on a fake Redis and a fake login server, with a clock that
 * the test moves. Access tokens last five minutes, as at the login server.
 */
export function sessionFixtures() {
  let time = START
  const now = () => time
  const fake = fakeRedis(now)
  let count = 0

  const newTokens = (name = "alice"): SessionTokens => {
    count += 1
    return {
      access: `access-${name}-${count}`,
      accessUntil: now() + 300_000,
      refresh: `refresh-${name}-${count}`,
    }
  }
  const signedIn = (person = ALICE, name?: string): SignedIn => ({
    person,
    tokens: newTokens(name),
    method: null,
  })

  const loginServer = {
    begin: vi.fn<LoginServer["begin"]>(() =>
      Promise.resolve({
        url: "https://login.example.test/auth?state=the-state",
        pending: {
          state: "the-state",
          nonce: "the-nonce",
          verifier: "the-verifier",
        },
      }),
    ),
    finish: vi.fn<LoginServer["finish"]>(() => Promise.resolve(signedIn())),
    refresh: vi.fn<LoginServer["refresh"]>(() => Promise.resolve(newTokens())),
    revoke: vi.fn<LoginServer["revoke"]>(() => Promise.resolve()),
  }
  const store = createSessionStore({
    redis: fake.redis,
    prefix: "test:",
    sealingKey: SEALING_KEY,
    now,
  })
  const sessions = createWebSessions({ store, loginServer, now })
  const services: SessionServices = {
    settings: {
      issuer: "https://login.example.test",
      clientId: "app",
      clientSecret: "the-client-secret",
      sealingKey: SEALING_KEY,
      redisUrl: "redis://redis",
      redisPrefix: "test:",
      origin: "https://site.example.test",
    },
    loginServer,
    sessions,
    now,
  }
  return {
    fake,
    store,
    sessions,
    loginServer,
    services,
    signedIn,
    newTokens,
    now,
    wait: (milliseconds: number) => {
      time += milliseconds
    },
  }
}
