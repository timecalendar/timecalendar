import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto"

// AES-256-GCM: what is sealed can neither be read nor changed without the key.

const NONCE_BYTES = 12
const TAG_BYTES = 16

const keyBytes = (key: string) => Buffer.from(key, "base64")

export const isSealingKey = (key: string) => keyBytes(key).length === 32

/** `place` is where the value is kept: moved elsewhere, it no longer opens. */
export function seal(key: string, place: string, value: unknown): string {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv("aes-256-gcm", keyBytes(key), nonce)
  cipher.setAAD(Buffer.from(place))
  const text = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ])
  return Buffer.concat([nonce, cipher.getAuthTag(), text]).toString("base64url")
}

/** `null` for a value that this key did not seal for this place. */
export function unseal(key: string, place: string, sealed: string): unknown {
  try {
    const bytes = Buffer.from(sealed, "base64url")
    const decipher = createDecipheriv(
      "aes-256-gcm",
      keyBytes(key),
      bytes.subarray(0, NONCE_BYTES),
      { authTagLength: TAG_BYTES },
    )
    decipher.setAAD(Buffer.from(place))
    decipher.setAuthTag(bytes.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES))
    const text = Buffer.concat([
      decipher.update(bytes.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ])
    return JSON.parse(text.toString("utf8")) as unknown
  } catch {
    return null
  }
}

export const randomId = () => randomBytes(32).toString("base64url")

export const fingerprint = (value: string) =>
  createHash("sha256").update(value).digest("base64url")
