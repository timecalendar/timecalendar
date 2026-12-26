import type { SignInIdentity } from "@timecalendar/client-core/sync"

import { getString, remove, setString, STORAGE_KEYS } from "@/storage"

// Who is signed in, for the screens. Kept beside the settings of the app and not with
// the tokens: an uninstall and a change of server erase this place, and secure storage
// survives both on an iPhone.
//
// `person` is here from the sign-in to the end of the joining, and says that no account
// was joined yet: the data of this phone may still be of the student before. An app that
// is killed in between then goes on with the joining, or undoes the sign-in.

type Stored = Omit<SignInIdentity, "person"> & {
  readonly person?: string
  /** The sign-in of this student. A token with another one is somebody else's. */
  readonly signInId?: string | null
  /** The session is over: no token belongs to this name. */
  readonly isEnded?: true
  /** The student whose session a sign-in took the place of, until it has joined. */
  readonly before?: Stored
}

const METHODS: readonly unknown[] = ["apple", "google", "email"]

function toIdentity(stored: Stored | undefined): SignInIdentity | null {
  if (!METHODS.includes(stored?.method)) return null
  const { person, method, address } = stored!
  return {
    person: typeof person === "string" ? person : "",
    method,
    address: address ?? null,
  }
}

function readStored(): Stored | undefined {
  const raw = getString(STORAGE_KEYS.phoneSessionIdentity)
  try {
    return (JSON.parse(raw ?? "null") as Stored | null) ?? undefined
  } catch {
    return undefined
  }
}

export const readIdentity = (): SignInIdentity | null =>
  toIdentity(readStored())

export const hasSessionEnded = (): boolean => readStored()?.isEnded === true

export const readSignInId = (): string | null => readStored()?.signInId ?? null

/** Who comes back when the last sign-in is undone. */
export const readIdentityBefore = (): SignInIdentity | null =>
  toIdentity(readStored()?.before)

const toStored = ({ person, ...shown }: SignInIdentity): Stored =>
  hasJoined({ person }) ? shown : { ...shown, person }

export const writeIdentity = (
  identity: SignInIdentity,
  signInId: string | null,
  before: SignInIdentity | null = null,
): void => {
  const stored: Stored = {
    ...toStored(identity),
    signInId,
    ...(before && { before: toStored(before) }),
  }
  setString(STORAGE_KEYS.phoneSessionIdentity, JSON.stringify(stored))
}

/** This student signs in again, with the data that is here. */
export const writeEndedIdentity = (
  identity: SignInIdentity,
  signInId: string | null,
): void => {
  const stored: Stored = { ...toStored(identity), signInId, isEnded: true }
  setString(STORAGE_KEYS.phoneSessionIdentity, JSON.stringify(stored))
}

export function eraseIdentity(): void {
  remove(STORAGE_KEYS.phoneSessionIdentity)
  // The storage says nothing when a full phone refuses.
  if (getString(STORAGE_KEYS.phoneSessionIdentity) !== undefined)
    throw new Error("The identity could not be erased")
}

/** Whether the data of this phone is the one of this student's account. */
export const hasJoined = ({ person }: Pick<SignInIdentity, "person">) =>
  person === ""
