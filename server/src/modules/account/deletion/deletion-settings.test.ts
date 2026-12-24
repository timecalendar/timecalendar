import { generateKeyPairSync } from "node:crypto"
import { sanitizeLog } from "config/observability/sanitize-log"
import {
  describeMissing,
  readDeletionSettings,
} from "modules/account/deletion/deletion-settings"

const KEY = generateKeyPairSync("ec", { namedCurve: "P-256" })
  .privateKey.export({ format: "der", type: "pkcs8" })
  .toString("base64")
const LOGIN = "0d52a1f3-0000-4000-8000-000000000001"

const NOTHING = {
  OIDC_ISSUER: "",
  KEYCLOAK_ADMIN_URL: "",
  KEYCLOAK_ADMIN_CLIENT_ID: "",
  KEYCLOAK_ADMIN_CLIENT_SECRET: "",
  APPLE_SIGN_IN_CLIENT_ID: "",
  APPLE_SIGN_IN_KEY: "",
  ACCOUNT_DELETION_HASH_KEY: "",
  DELETION_RECORD_S3_URL: "",
  ACCOUNT_KEPT_LOGINS: "",
  ACCOUNT_SMTP_URL: "",
  ACCOUNT_SMTP_FROM: "",
  ACCOUNT_DELETION_CRON: "",
}
const EVERYTHING = {
  OIDC_ISSUER: "https://login.example.test/realms/students",
  KEYCLOAK_ADMIN_URL: "http://keycloak.example.test/",
  KEYCLOAK_ADMIN_CLIENT_ID: "account-deletion",
  KEYCLOAK_ADMIN_CLIENT_SECRET: "marked-secret",
  APPLE_SIGN_IN_CLIENT_ID: "app.example.signin",
  APPLE_SIGN_IN_KEY: `TEAM:KEYID:${KEY}`,
  ACCOUNT_DELETION_HASH_KEY: "marked-secret",
  DELETION_RECORD_S3_URL:
    "https://id:marked%2Fsecret@s3.example.test/records/a/b?region=west",
  ACCOUNT_KEPT_LOGINS: ` ${LOGIN.toUpperCase()}, `,
  ACCOUNT_SMTP_URL: "smtps://user:marked-secret@mail.example.test:465",
  ACCOUNT_SMTP_FROM: "TimeCalendar <account@example.test>",
  ACCOUNT_DELETION_CRON: "*/5 * * * *",
}

describe("readDeletionSettings", () => {
  it("reads every part", () => {
    const settings = readDeletionSettings(EVERYTHING)

    expect(settings.loginAdmin).toMatchObject({
      url: "http://keycloak.example.test",
      realm: "students",
    })
    expect(settings.apple).toMatchObject({ teamId: "TEAM", keyId: "KEYID" })
    expect(settings.records).toMatchObject({
      endpoint: "https://s3.example.test",
      region: "west",
      bucket: "records",
      prefix: "a/b/",
      secretAccessKey: "marked/secret",
    })
    expect(settings.mail).not.toBeNull()
    expect(settings.keptLogins).toEqual([LOGIN])
    expect(settings.hasDeletionJob).toBe(true)
    expect(describeMissing(settings)).toEqual([])
  })

  it("turns every part off without its settings", () => {
    const settings = readDeletionSettings(NOTHING)

    expect(settings).toEqual({
      loginAdmin: null,
      apple: null,
      records: null,
      mail: null,
      keptLogins: [],
      hasDeletionJob: false,
    })
    expect(describeMissing(settings)).toHaveLength(5)
  })

  it("says what is off in words the log keeps", () => {
    const all = { ...readDeletionSettings(NOTHING), keptLogins: null }
    const lines = describeMissing(all)
    expect(lines).toHaveLength(6)
    for (const line of lines) expect(sanitizeLog(line).body).toBe(line)
  })

  it.each([
    ["loginAdmin", { OIDC_ISSUER: "https://login.example.test" }],
    ["loginAdmin", { KEYCLOAK_ADMIN_URL: "keycloak" }],
    ["loginAdmin", { KEYCLOAK_ADMIN_CLIENT_SECRET: "" }],
    ["apple", { APPLE_SIGN_IN_KEY: KEY }],
    ["apple", { APPLE_SIGN_IN_KEY: "TEAM:KEYID:marked-secret" }],
    ["records", { DELETION_RECORD_S3_URL: "https://s3.example.test/records" }],
    [
      "records",
      { DELETION_RECORD_S3_URL: "https://id:marked-secret@s3.example.test" },
    ],
    ["records", { ACCOUNT_DELETION_HASH_KEY: "" }],
    ["mail", { ACCOUNT_SMTP_URL: "https://marked-secret.example.test" }],
    ["mail", { ACCOUNT_SMTP_FROM: "" }],
    // An address in place of an id would protect nobody.
    ["keptLogins", { ACCOUNT_KEPT_LOGINS: `${LOGIN},reviewer@example.test` }],
  ] as const)("turns only %s off with %o", (part, change) => {
    const settings = readDeletionSettings({ ...EVERYTHING, ...change })

    expect(settings[part]).toBeNull()
    expect(describeMissing(settings)).toHaveLength(1)
    expect(describeMissing(settings).join()).not.toMatch(/marked|@/)
  })
})
