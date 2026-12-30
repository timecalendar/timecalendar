import "@/lib/zod-setup"
import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { z } from "zod"
import type { LoginServer, SignedIn } from "./loginServer.server"
import type {
  Session,
  SessionStore,
  SessionTokens,
} from "./sessionStore.server"

export interface WebSessionsOptions {
  store: SessionStore
  loginServer: LoginServer
  now: () => number
}

/** A token is renewed a little before its end, so that it lasts for the call. */
const MARGIN = 30_000

export function createWebSessions({
  store,
  loginServer,
  now,
}: WebSessionsOptions) {
  /** Nobody holds the tokens any more, so a failure here changes nothing. */
  const revoke = async (tokens: (SessionTokens | null | undefined)[]) => {
    await Promise.allSettled(
      tokens.flatMap((some) =>
        some ? [loginServer.revoke(some.refresh)] : [],
      ),
    )
  }

  const isUsable = (tokens: SessionTokens, refused?: string) =>
    tokens.access !== refused && tokens.accessUntil - MARGIN > now()

  const end = async (id: string, person?: string) => {
    let isOtherPerson = false
    const change = await store.change(id, (session) => {
      isOtherPerson = person !== undefined && session.person !== person
      return isOtherPerson ? session : null
    })
    if (isOtherPerson) return false
    await revoke([change?.before.tokens, change?.before.apple])
    return true
  }

  return {
    check: store.check,
    read: store.read,

    /** Returns the new id. The session this browser had before ends. */
    async start(
      { person, tokens, method }: SignedIn,
      isLong: boolean,
      previousId: string | null,
    ): Promise<string> {
      const at = now()
      const id = await store
        .create({
          person,
          method: method ?? "email",
          signedInAt: at,
          lastUsedAt: at,
          isLong,
          tokens,
          apple: null,
        })
        .catch(async (error: unknown) => {
          await revoke([tokens])
          throw error
        })
      // The student is signed in all the same: nobody can use the old one.
      if (previousId) await end(previousId).catch(() => undefined)
      return id
    },

    /**
     * An access token that works, `null` when the session is over. `refused` is
     * the token that our API just refused. Pass `known` when the caller already
     * read the session in the same request to avoid a second Redis read and decrypt.
     * Requests that arrive together wait for the first one, and share the token it renewed.
     */
    async accessToken(
      id: string,
      refused?: string,
      known?: Session,
    ): Promise<string | null> {
      const session = known ?? (await store.read(id))
      if (!session) return null
      if (isUsable(session.tokens, refused)) return session.tokens.access
      const change = await store.change(id, async (current) => {
        if (isUsable(current.tokens, refused)) return current
        const tokens = await loginServer.refresh(current.tokens.refresh)
        const apple = appleConfirmation(current, now()) ? current.apple : null
        return tokens && { ...current, tokens, apple, lastUsedAt: now() }
      })
      if (!change?.after?.apple) await revoke([change?.before.apple])
      return change?.after?.tokens.access ?? null
    },

    /** Keeps the second sign-in, unless Apple answered for somebody else. */
    async confirmWithApple(
      id: string | null,
      { person, tokens }: SignedIn,
    ): Promise<"confirmed" | "otherPerson" | "changed"> {
      let isOtherPerson = false
      const change = id
        ? await store.change(id, (session) => {
            isOtherPerson = session.person !== person
            return isOtherPerson ? session : { ...session, apple: tokens }
          })
        : null
      if (!change || isOtherPerson) await revoke([tokens])
      else await revoke([change.before.apple])
      if (!change) return "changed"
      return isOtherPerson ? "otherPerson" : "confirmed"
    },

    /** Once the confirmation is used or cancelled, nothing keeps its tokens. */
    async forgetApple(id: string): Promise<void> {
      const change = await store.change(id, (session) =>
        session.apple ? { ...session, apple: null } : session,
      )
      await revoke([change?.before.apple])
    },

    /**
     * Ends the session here and at the login server. `false`, and nothing ends,
     * when it belongs to somebody else than `person`: a tab that stayed open
     * asks for the student it still shows.
     */
    end,
  }
}

export type WebSessions = ReturnType<typeof createWebSessions>

const addressClaim = z.object({ email: z.string().min(1) })

/**
 * The address of the student, only to show it to them. The token needs no
 * check: it came from the login server itself.
 */
export const addressOf = ({ tokens }: Session): string | null => {
  try {
    const claims = Buffer.from(tokens.access.split(".")[1] ?? "", "base64url")
    return addressClaim.parse(JSON.parse(claims.toString())).email
  } catch {
    return null
  }
}

/** The address Apple gives for a student who hides theirs. It tells them nothing. */
const HIDDEN_BY_APPLE = /@privaterelay\.appleid\.com$/i

/** Who is signed in, for their own page only. */
export const identityOf = (session: Session): SignInIdentity => {
  const address = addressOf(session)
  return {
    person: session.person,
    method: session.method ?? "email",
    address: address && !HIDDEN_BY_APPLE.test(address) ? address : null,
  }
}

/** The token of the second sign-in, while it is valid. */
export const appleConfirmation = (session: Session, now: number) =>
  session.apple && session.apple.accessUntil > now ? session.apple.access : null
