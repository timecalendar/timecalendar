import { type LoginSession, revokeSession } from "@/api/login-server"
import { isRemovingData } from "@/config/data-removal"
import { recordUnknownError } from "@/firebase"
import {
  getSecret,
  removeSecret,
  SECURE_KEYS,
  setSecret,
} from "@/storage/secure"

// The sessions the student ended on this phone, until the login server knows. It is
// told at once with a network, else at the next connection. A phone where nobody
// signed out has nothing here, and never contacts the login server.

export type SessionToEnd = LoginSession

const isSession = (value: unknown): value is SessionToEnd => {
  const { issuer, clientId, refreshToken } = (value ?? {}) as Partial<
    Record<keyof SessionToEnd, unknown>
  >
  return [issuer, clientId, refreshToken].every(
    (part) => typeof part === "string",
  )
}

// After the cold-start read proves no sessions are waiting in SecureStore,
// skip Keychain/Keystore IPC on foreground resumes and reconnects until a
// session is remembered again. `writeGeneration` prevents an in-flight read
// from caching empty after a concurrent write began.
let knownEmpty = false
let writeGeneration = 0

/** Resets the in-memory empty-store cache between unit tests. */
export function resetSessionEndingsCacheForTests(): void {
  knownEmpty = false
  writeGeneration++
}

async function read(): Promise<SessionToEnd[]> {
  if (knownEmpty) return []
  const generation = writeGeneration
  const raw = await getSecret(SECURE_KEYS.sessionsToEnd)
  if (raw === null) {
    if (writeGeneration === generation) knownEmpty = true
    return []
  }
  try {
    const value: unknown = JSON.parse(raw)
    const sessions = Array.isArray(value) ? value.filter(isSession) : []
    if (sessions.length === 0 && writeGeneration === generation) {
      knownEmpty = true
    }
    return sessions
  } catch {
    return []
  }
}

let writing: Promise<unknown> = Promise.resolve()

/** One change at a time: a session added while another one ends is not lost. */
function change(
  edit: (sessions: SessionToEnd[]) => SessionToEnd[],
): Promise<void> {
  const next = writing.then(async () => {
    const sessions = edit(await read())
    writeGeneration++
    if (sessions.length === 0) {
      await removeSecret(SECURE_KEYS.sessionsToEnd)
      knownEmpty = true
    } else {
      knownEmpty = false
      await setSecret(SECURE_KEYS.sessionsToEnd, JSON.stringify(sessions))
    }
  })
  writing = next.catch(() => undefined)
  return next
}

export const rememberSessionToEnd = (session: SessionToEnd): Promise<void> => {
  writeGeneration++
  knownEmpty = false
  return change((sessions) => [
    ...sessions.filter(
      ({ refreshToken }) => refreshToken !== session.refreshToken,
    ),
    session,
  ])
}

async function end(session: SessionToEnd): Promise<"ended" | "later"> {
  const status = await revokeSession(session)
  if (status === 200) return "ended"
  if (status !== 400 && status !== 401) return "later"
  // Refused as it is: asking again would change nothing.
  recordUnknownError(
    new Error(`The login server answered ${status}`),
    "account/end-session",
  )
  return "ended"
}

/** Refresh tokens of sessions that our server still uses. Empty after a kill. */
const held = new Set<string>()

/**
 * Remembers a session that ends soon, but not before the function returned is called: a
 * return to the app would end it under a deletion that needs it.
 */
export async function holdSessionToEnd(
  session: SessionToEnd,
): Promise<() => void> {
  held.add(session.refreshToken)
  const release = () => {
    if (held.delete(session.refreshToken)) void endSessions()
  }
  try {
    await rememberSessionToEnd(session)
  } catch (error) {
    held.delete(session.refreshToken)
    throw error
  }
  return release
}

let ending: Promise<void> | undefined
let nextEnding: Promise<void> | undefined

/**
 * Tells the login server. Never rejects: what fails waits for the next time. A pass under
 * way has read its list already, so a call during it makes one more pass after it.
 */
export function endSessions(): Promise<void> {
  if (!ending) {
    ending = tellLoginServer().finally(() => {
      ending = undefined
    })
    return ending
  }
  nextEnding ??= ending.then(() => {
    nextEnding = undefined
    return endSessions()
  })
  return nextEnding
}

async function tellLoginServer(): Promise<void> {
  try {
    // The app restarts in a moment, and does it then.
    if (isRemovingData()) return
    const sessions = (await read()).filter(
      ({ refreshToken }) => !held.has(refreshToken),
    )
    await Promise.all(
      sessions.map(async (session) => {
        if ((await end(session)) === "later") return
        await change((left) =>
          left.filter(
            ({ refreshToken }) => refreshToken !== session.refreshToken,
          ),
        )
      }),
    )
  } catch (error) {
    recordUnknownError(error, "account/end-session")
  }
}
