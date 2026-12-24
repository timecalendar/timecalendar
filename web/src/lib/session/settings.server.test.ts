import { describe, expect, it } from "vitest"
import { Redis } from "ioredis"
import { readSessionSettings } from "./settings.server"
import { SEALING_KEY } from "./testing/sessionFixtures"

const COMPLETE = {
  OIDC_ISSUER: "https://login.example.test/realms/students",
  OIDC_CLIENT_ID: "app",
  OIDC_CLIENT_SECRET: "a-secret",
  WEB_SESSION_KEY: SEALING_KEY,
  REDIS_URL: "redis://redis:6379",
  VITE_FRONTEND_URL: "https://site.example.test/",
}

describe("readSessionSettings", () => {
  it("reads every setting", () => {
    expect(readSessionSettings(COMPLETE)).toEqual({
      issuer: "https://login.example.test/realms/students",
      clientId: "app",
      clientSecret: "a-secret",
      sealingKey: SEALING_KEY,
      redisUrl: "redis://redis:6379",
      redisPrefix: "tc-web-session:",
      origin: "https://site.example.test",
    })
  })

  it.each(Object.keys(COMPLETE))("has no sign-in without %s", (name) => {
    expect(readSessionSettings({ ...COMPLETE, [name]: undefined })).toBeNull()
    expect(readSessionSettings({ ...COMPLETE, [name]: "" })).toBeNull()
  })

  it("has no sign-in with a key that is too short", () => {
    const WEB_SESSION_KEY = Buffer.alloc(16).toString("base64")
    expect(readSessionSettings({ ...COMPLETE, WEB_SESSION_KEY })).toBeNull()
  })

  it.each([
    "redis://:not-a-secret@redis:6379/2",
    "rediss://student:100%25@redis",
  ])("accepts the address of Redis %s", (REDIS_URL) => {
    const settings = readSessionSettings({ ...COMPLETE, REDIS_URL })
    expect(settings?.redisUrl).toBe(REDIS_URL)
    const redis = new Redis(REDIS_URL, { lazyConnect: true })
    expect(redis.options.host).toBe("redis")
  })

  // The errors of `new Redis()` quote the address, and an error ends in a log.
  it.each([
    "redis://:not/a/secret@redis:6379",
    "redis://:not-a-secret@redis:port",
    "redis://:100%@redis:6379",
    "redis:not-a-secret@redis",
    "https://:not-a-secret@redis",
    "not-a-secret",
  ])("has no sign-in, and no error, with the address %s", (REDIS_URL) => {
    expect(readSessionSettings({ ...COMPLETE, REDIS_URL })).toBeNull()
  })

  it("keeps the sessions of a local environment apart", () => {
    expect(
      readSessionSettings({ ...COMPLETE, REDIS_KEY_PREFIX: "mine:" })
        ?.redisPrefix,
    ).toBe("mine:tc-web-session:")
  })
})
