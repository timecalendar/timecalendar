import type { SyncClient, SyncMemory } from "@timecalendar/client-core/sync"

import { quiesceQueryRuntime } from "@/api/query-client"
import { getDataRemoval, setDataRemoval } from "@/config/data-removal"
import { db, syncState } from "@/db"
import { rememberRegistrationToEnd } from "@/features/notifications/data"
import { recordUnknownError } from "@/firebase"
import { getString, remove, setString, STORAGE_KEYS } from "@/storage"
import { restartApp } from "@/updates/restart-app"

import { erasePhone } from "./erase-phone"
import { endPhoneSession, getSignIn, isOtherSignIn } from "./phone-session"

// Leaving an account happens in several places that no transaction covers: the
// database, the session, the widget. A word written before says how far it went, and
// the next start of the app ends it.
//
// - "signingOut": the data stays, or the copy set aside takes its place. It is written
//   with the sign-in that ends, and the next start ends no other one.
// - "removing": the engine was asked to erase, and may have answered with a question.
// - "erasing": the answer was yes. Everything goes.
type Journal = `signingOut ${string}` | "removing" | "erasing"

const toSigningOut = (signIn: string | null): Journal =>
  `signingOut ${JSON.stringify(signIn)}`

const readJournal = (): string | undefined =>
  getString(STORAGE_KEYS.accountLeaving)
const writeJournal = (value: Journal): void =>
  setString(STORAGE_KEYS.accountLeaving, value)
const clearJournal = (): void => remove(STORAGE_KEYS.accountLeaving)
/** Another step can have begun since this one wrote its word: that word stays. */
function clearOwnWord(word: string): void {
  if (readJournal() === word) clearJournal()
}
/** On a full phone the word can stay, without an error. */
function clearJournalOrThrow(): void {
  clearJournal()
  if (readJournal() !== undefined)
    throw new Error("The word of the leaving was not removed")
}

/** What this phone remembers of the account whose data is here, null without one. */
export function getAccountHere(): Partial<SyncMemory> | null {
  const memory = db.select().from(syncState).get()?.memory
  if (!memory) return null
  try {
    return { status: "on", ...(JSON.parse(memory) as Partial<SyncMemory>) }
  } catch {
    return { status: "on" }
  }
}

/**
 * Erases everything, then starts the app again: that ends the work under way for
 * good. It asks nothing, and sends no deletion to the server.
 */
export async function eraseEverything(): Promise<void> {
  if (getDataRemoval() === "running") return
  setDataRemoval("running")
  try {
    // At the next try it is there, and a full phone could refuse to write it again.
    if (readJournal() !== "erasing") writeJournal("erasing")
    // At once: a sign-in that is being kept now is undone, and none begins any more.
    await Promise.all([quiesceQueryRuntime(), endPhoneSession()])
    rememberRegistrationToEnd()
    await erasePhone()
    // Before the restart, or it would begin again without end.
    clearJournalOrThrow()
    await restartApp("data-removal")
  } catch (error) {
    recordUnknownError(error, "account/remove-data")
    setDataRemoval("failed")
  }
}

/** "ask" is a question for the student: nothing was erased. */
type Step = { readonly step: "ask" | "done" }

/** The engine erases what it holds in one transaction, the app all the rest. */
export async function removeData<Answer extends Step>(
  askEngine: () => Promise<Answer>,
): Promise<Answer> {
  // Without a memory, the next start could not tell whether the engine erased.
  if (getAccountHere()) writeJournal("removing")
  let answer: Answer
  try {
    answer = await askEngine()
  } catch (error) {
    clearOwnWord("removing")
    throw error
  }
  if (answer.step === "done") await eraseEverything()
  else clearOwnWord("removing")
  return answer
}

/** Signs out, and touches none of the data the phone shows. */
export async function leaveData<Answer extends Step>(
  askEngine: () => Promise<Answer>,
): Promise<Answer> {
  const signIn = getSignIn()
  const word = toSigningOut(signIn)
  writeJournal(word)
  let answer: Answer
  try {
    answer = await askEngine()
  } catch (error) {
    clearOwnWord(word)
    throw error
  }
  // Whoever signed in meanwhile stays: this end is not theirs.
  if (answer.step === "done" && !isOtherSignIn(signIn)) {
    try {
      await endPhoneSession()
    } catch (error) {
      // The engine has signed out already. The word stays: the next start tries again.
      recordUnknownError(error, "account/end-session")
      return answer
    }
  }
  clearOwnWord(word)
  return answer
}

/**
 * "This account was deleted" was read: the phone forgets the account, and keeps the data.
 * A "removing" left by a removal that did not happen goes first: without an account, the
 * next start would take it for a removal to finish, and erase everything.
 */
export async function closeAccountDeleted(
  client: Pick<SyncClient, "closeAccountDeleted">,
): Promise<void> {
  if (readJournal() === "removing") clearJournalOrThrow()
  await client.closeAccountDeleted()
}

/** Whether something waits for `mustEraseAtStart`. It does not read the database. */
export const isLeavingUnfinished = (): boolean => readJournal() !== undefined

/**
 * When the app starts, before anything reads the data. True when all must still be
 * erased: the caller runs `eraseEverything` and shows nothing of the app.
 */
export function mustEraseAtStart(): boolean {
  const journal = readJournal()
  if (journal === undefined) return false
  if (journal === "erasing") return true
  const account = getAccountHere()
  if (journal === "removing" && !account) return true
  const isSigningOut =
    journal === toSigningOut(getSignIn()) ||
    // Written by a version that did not say for whom.
    journal === "signingOut"
  if (isSigningOut && account?.status !== "on")
    void endPhoneSession()
      .then(() => clearOwnWord(journal))
      .catch((error: unknown) =>
        recordUnknownError(error, "account/sign-out-at-start"),
      )
  else clearJournal()
  return false
}
