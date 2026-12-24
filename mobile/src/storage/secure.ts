import {
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  deleteItemAsync,
  getItemAsync,
  setItemAsync,
} from "expo-secure-store"

import { isRemovingData } from "@/config/data-removal"

// Thin seam over expo-secure-store: the only place that imports it. A secret that is
// not one of these keys has nowhere to go, and each key says what happens to it when
// the student removes the data of the phone.

export const SECURE_KEYS = {
  /** The session of this phone, with its refresh token. */
  phoneSession: "phoneSession.session",
  /** The visit to the sign-in page under way, for a return after the app was killed. */
  signIn: "phoneSession.signIn",
  /** Sessions the student ended here, until the login server has ended them too. */
  sessionsToEnd: "leavingAccount.sessionsToEnd",
} as const

export type SecureKey = (typeof SECURE_KEYS)[keyof typeof SECURE_KEYS]

/**
 * The tokens of a session are "erased". Whoever adds one also gives the session to
 * `setPhoneSession` (features/account/data/leaving), or nobody ends it on the server.
 */
export const SECURE_KEYS_AT_REMOVAL: Readonly<
  Record<SecureKey, "erased" | "leavesWhenEnded">
> = {
  [SECURE_KEYS.phoneSession]: "erased",
  [SECURE_KEYS.signIn]: "erased",
  [SECURE_KEYS.sessionsToEnd]: "leavesWhenEnded",
}

/** Null when there is none. Rejects when the storage cannot be read. */
export const getSecret = (key: SecureKey): Promise<string | null> =>
  getItemAsync(key)

export async function setSecret(key: SecureKey, value: string): Promise<void> {
  // A token refresh that ends after the removal.
  if (isRemovingData() && SECURE_KEYS_AT_REMOVAL[key] === "erased") return
  await setItemAsync(key, value, {
    // Readable by background work, and never copied to another phone.
    keychainAccessible: AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  })
}

export const removeSecret = (key: SecureKey): Promise<void> =>
  deleteItemAsync(key)

export async function eraseSecrets(): Promise<void> {
  await Promise.all(
    Object.values(SECURE_KEYS).map(async (key) => {
      if (SECURE_KEYS_AT_REMOVAL[key] === "erased") await removeSecret(key)
    }),
  )
}
