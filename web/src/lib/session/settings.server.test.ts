import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { readSessionSettings } from "./settings.server"
import { SEALING_KEY } from "./testing/sessionFixtures"

const directory = mkdtempSync(join(tmpdir(), "session-settings-"))
afterAll(() => rmSync(directory, { recursive: true }))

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

  it("reads the address of Redis from a file, and does without the file", () => {
    const file = join(directory, "redis-url")
    writeFileSync(file, "redis://from-a-file:6379\n")
    const source = { ...COMPLETE, REDIS_URL: undefined, REDIS_URL_FILE: file }
    expect(readSessionSettings(source)?.redisUrl).toBe(
      "redis://from-a-file:6379",
    )
    rmSync(file)
    expect(readSessionSettings(source)).toBeNull()
  })

  it("keeps the sessions of a local environment apart", () => {
    expect(
      readSessionSettings({ ...COMPLETE, REDIS_KEY_PREFIX: "mine:" })
        ?.redisPrefix,
    ).toBe("mine:tc-web-session:")
  })
})
