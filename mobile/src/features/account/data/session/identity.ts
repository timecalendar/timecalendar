import type { SignInIdentity } from "@timecalendar/client-core/sync"

import { getString, remove, setString, STORAGE_KEYS } from "@/storage"

// Who is signed in, for the screens. Kept beside the settings of the app and not with
// the tokens: an uninstall and a change of server erase this place, and secure storage
// survives both on an iPhone.

const METHODS: readonly unknown[] = ["apple", "google", "email"]

export function readIdentity(): SignInIdentity | null {
  const raw = getString(STORAGE_KEYS.phoneSessionIdentity)
  if (raw === undefined) return null
  try {
    const { person, method, address } = JSON.parse(raw) as SignInIdentity
    return typeof person === "string" && METHODS.includes(method)
      ? { person, method, address: address ?? null }
      : null
  } catch {
    return null
  }
}

export const writeIdentity = (identity: SignInIdentity): void =>
  setString(STORAGE_KEYS.phoneSessionIdentity, JSON.stringify(identity))

export const eraseIdentity = (): void =>
  remove(STORAGE_KEYS.phoneSessionIdentity)
