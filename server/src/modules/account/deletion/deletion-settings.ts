import { createPrivateKey, type KeyObject } from "node:crypto"
import { isUUID } from "class-validator"
import {
  ACCOUNT_DELETION_CRON,
  ACCOUNT_DELETION_HASH_KEY,
  ACCOUNT_KEPT_LOGINS,
  ACCOUNT_SMTP_FROM,
  ACCOUNT_SMTP_URL,
  APPLE_SIGN_IN_CLIENT_ID,
  APPLE_SIGN_IN_KEY,
  DELETION_RECORD_S3_URL,
  KEYCLOAK_ADMIN_CLIENT_ID,
  KEYCLOAK_ADMIN_CLIENT_SECRET,
  KEYCLOAK_ADMIN_URL,
  OIDC_ISSUER,
} from "config/constants"

/** The administration of the login server, for the realm of the issuer. */
export interface LoginAdminSettings {
  issuer: string
  /** Address of Keycloak itself, without a realm. */
  url: string
  realm: string
  clientId: string
  clientSecret: string
}

export interface AppleSettings {
  revokeUrl: string
  /** The Services ID. */
  clientId: string
  teamId: string
  keyId: string
  key: KeyObject
}

export interface RecordSettings {
  endpoint: string
  region: string
  bucket: string
  /** Ends with a slash, or is empty. */
  prefix: string
  accessKeyId: string
  secretAccessKey: string
  hashKey: string
}

export interface MailSettings {
  url: string
  from: string
}

/** Null: absent or unreadable. That part stays off, and the others work. */
export interface DeletionSettings {
  loginAdmin: LoginAdminSettings | null
  apple: AppleSettings | null
  records: RecordSettings | null
  mail: MailSettings | null
  /**
   * The ids, at the login server, of the logins no cleaning erases. Null when
   * one of them is not an id: the cleaning then erases nothing.
   */
  keptLogins: readonly string[] | null
  /** Whether the job that finishes the deletions runs. */
  hasDeletionJob: boolean
}

export const DELETION_SETTINGS = Symbol("DELETION_SETTINGS")

type Env = Record<
  | "OIDC_ISSUER"
  | "KEYCLOAK_ADMIN_URL"
  | "KEYCLOAK_ADMIN_CLIENT_ID"
  | "KEYCLOAK_ADMIN_CLIENT_SECRET"
  | "APPLE_SIGN_IN_CLIENT_ID"
  | "APPLE_SIGN_IN_KEY"
  | "ACCOUNT_DELETION_HASH_KEY"
  | "DELETION_RECORD_S3_URL"
  | "ACCOUNT_KEPT_LOGINS"
  | "ACCOUNT_SMTP_URL"
  | "ACCOUNT_SMTP_FROM"
  | "ACCOUNT_DELETION_CRON",
  string
>

export const readDeletionSettings = (env: Env): DeletionSettings => ({
  loginAdmin: readLoginAdmin(env),
  apple: readApple(env),
  records: readRecords(env),
  mail:
    isAddress(env.ACCOUNT_SMTP_URL, ["smtp:", "smtps:"]) &&
    env.ACCOUNT_SMTP_FROM
      ? { url: env.ACCOUNT_SMTP_URL, from: env.ACCOUNT_SMTP_FROM }
      : null,
  keptLogins: readKeptLogins(env.ACCOUNT_KEPT_LOGINS),
  hasDeletionJob: env.ACCOUNT_DELETION_CRON !== "",
})

export const deletionSettingsFromEnv = () =>
  readDeletionSettings({
    OIDC_ISSUER,
    KEYCLOAK_ADMIN_URL,
    KEYCLOAK_ADMIN_CLIENT_ID,
    KEYCLOAK_ADMIN_CLIENT_SECRET,
    APPLE_SIGN_IN_CLIENT_ID,
    APPLE_SIGN_IN_KEY,
    ACCOUNT_DELETION_HASH_KEY,
    DELETION_RECORD_S3_URL,
    ACCOUNT_KEPT_LOGINS,
    ACCOUNT_SMTP_URL,
    ACCOUNT_SMTP_FROM,
    ACCOUNT_DELETION_CRON,
  })

/** What is off, with the names of the settings and never a value. */
export const describeMissing = (settings: DeletionSettings): string[] =>
  [
    !settings.loginAdmin &&
      "erasing logins and ending other sessions (OIDC_ISSUER, KEYCLOAK_ADMIN_URL, KEYCLOAK_ADMIN_CLIENT_ID, KEYCLOAK_ADMIN_CLIENT_SECRET)",
    !settings.apple &&
      "withdrawing the access given at Apple (APPLE_SIGN_IN_CLIENT_ID, APPLE_SIGN_IN_KEY)",
    !settings.records &&
      "the deletion records (DELETION_RECORD_S3_URL, ACCOUNT_DELETION_HASH_KEY)",
    !settings.mail &&
      "the email about an unused account (ACCOUNT_SMTP_URL, ACCOUNT_SMTP_FROM)",
    !settings.keptLogins &&
      "cleaning unused accounts and logins (ACCOUNT_KEPT_LOGINS holds something that is not an id)",
    !settings.hasDeletionJob &&
      "finishing the deletions (ACCOUNT_DELETION_CRON)",
  ].filter((part) => part !== false)

const readLoginAdmin = (env: Env): LoginAdminSettings | null => {
  const realm = env.OIDC_ISSUER.match(/\/realms\/([^/]+)$/)?.[1]
  if (
    !realm ||
    !isAddress(env.KEYCLOAK_ADMIN_URL, ["http:", "https:"]) ||
    !env.KEYCLOAK_ADMIN_CLIENT_ID ||
    !env.KEYCLOAK_ADMIN_CLIENT_SECRET
  )
    return null
  return {
    issuer: env.OIDC_ISSUER,
    url: env.KEYCLOAK_ADMIN_URL.replace(/\/+$/, ""),
    realm,
    clientId: env.KEYCLOAK_ADMIN_CLIENT_ID,
    clientSecret: env.KEYCLOAK_ADMIN_CLIENT_SECRET,
  }
}

/** `TEAM:KEY_ID:KEY`, the key being the base64 lines of the .p8 file in one. */
const readApple = (env: Env): AppleSettings | null => {
  const [teamId, keyId, base64, ...rest] = env.APPLE_SIGN_IN_KEY.split(":")
  if (!env.APPLE_SIGN_IN_CLIENT_ID || !teamId || !keyId || !base64) return null
  if (rest.length > 0) return null
  try {
    return {
      revokeUrl: "https://appleid.apple.com/auth/revoke",
      clientId: env.APPLE_SIGN_IN_CLIENT_ID,
      teamId,
      keyId,
      key: createPrivateKey({
        key: Buffer.from(base64, "base64"),
        format: "der",
        type: "pkcs8",
      }),
    }
  } catch {
    return null
  }
}

/** `https://KEY_ID:SECRET@HOST/BUCKET/OPTIONAL/PREFIX?region=REGION`. */
const readRecords = (env: Env): RecordSettings | null => {
  if (!env.ACCOUNT_DELETION_HASH_KEY) return null
  try {
    const url = new URL(env.DELETION_RECORD_S3_URL)
    const [bucket, ...prefix] = url.pathname
      .split("/")
      .filter(Boolean)
      .map(decodeURIComponent)
    if (!/^https?:$/.test(url.protocol)) return null
    if (!bucket || !url.username || !url.password) return null
    return {
      endpoint: url.origin,
      region: url.searchParams.get("region") || "auto",
      bucket,
      prefix: prefix.map((part) => `${part}/`).join(""),
      accessKeyId: decodeURIComponent(url.username),
      secretAccessKey: decodeURIComponent(url.password),
      hashKey: env.ACCOUNT_DELETION_HASH_KEY,
    }
  } catch {
    return null
  }
}

const readKeptLogins = (list: string): string[] | null => {
  const ids = list
    .split(",")
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean)
  return ids.every((id) => isUUID(id)) ? ids : null
}

const isAddress = (value: string, protocols: string[]) =>
  URL.canParse(value) && protocols.includes(new URL(value).protocol)
