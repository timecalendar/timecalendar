import { hasAccountSignal } from "@/modules/sync/session/accountMarker"

// What this browser keeps of a student. That code is loaded only when it keeps an
// account, whoever it is of.

const load = () => import("@/modules/sync/session/publicPage")

export const keepsAccountOf = async (person: string) =>
  hasAccountSignal() && (await load()).keepsAccountOf(person)

/** Rejects when some of a deleted account can still be in this browser. */
export async function removeDeleted(person: string, session: string) {
  if (hasAccountSignal()) await (await load()).removeDeleted(person, session)
}

/** The question of the calendar, which knows what a sign-out loses. */
export const openSignOut = () => window.location.assign("/app?signOut=1")
