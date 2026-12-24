import { fingerprint, randomId, seal, unseal } from "./sealing.server"
import { UnavailableError } from "./unavailable"

const HOUR = 3_600_000
/** At most, from the sign-in, however much the session is used. */
export const SHORT_SESSION = 12 * HOUR
/** Without use, when the student asked to stay signed in. */
export const LONG_SESSION = 30 * 24 * HOUR

export interface SessionTokens {
  access: string
  /** Until when the access token can be used, in milliseconds since 1970. */
  accessUntil: number
  refresh: string
}

export interface Session {
  /** `getPerson` of the sign-in. */
  person: string
  signedInAt: number
  /** The last time the access token was renewed: use, to five minutes. */
  lastUsedAt: number
  isLong: boolean
  tokens: SessionTokens
  /** The second sign-in, with Apple, that comes before a deletion. */
  apple: SessionTokens | null
}

/** The commands used here, as `ioredis` has them. */
export interface RedisCommands {
  ping(): Promise<unknown>
  get(key: string): Promise<string | null>
  set(
    key: string,
    value: string,
    unit: "PX",
    milliseconds: number,
    condition: "NX" | "XX",
  ): Promise<unknown>
  del(key: string): Promise<unknown>
  eval(script: string, keys: number, ...values: string[]): Promise<unknown>
}

export interface SessionStoreOptions {
  redis: RedisCommands
  prefix: string
  sealingKey: string
  now: () => number
}

// Longer than all that is done while holding it.
const LOCK_TIME = 25_000
const LOCK_PATIENCE = 12_000
const LOCK_PAUSE = 50
const RELEASE =
  'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0'

const endsAt = (session: Session) =>
  session.isLong
    ? session.lastUsedAt + LONG_SESSION
    : session.signedInAt + SHORT_SESSION

const pause = () => new Promise((resolve) => setTimeout(resolve, LOCK_PAUSE))

const reach = <T>(command: Promise<T>): Promise<T> =>
  command.catch(() => {
    throw new UnavailableError("sessions")
  })

/**
 * The sessions, in Redis. Its keys are fingerprints of the ids and its values
 * are sealed: reading Redis gives neither a cookie nor a token.
 */
export function createSessionStore({
  redis,
  prefix,
  sealingKey,
  now,
}: SessionStoreOptions) {
  const keyOf = (id: string) => `${prefix}${fingerprint(id)}`

  const write = (key: string, session: Session, condition: "NX" | "XX") =>
    reach(
      redis.set(
        key,
        seal(sealingKey, key, session),
        "PX",
        Math.max(1, endsAt(session) - now()),
        condition,
      ),
    )

  const read = async (id: string): Promise<Session | null> => {
    const key = keyOf(id)
    const sealed = await reach(redis.get(key))
    const session = sealed
      ? (unseal(sealingKey, key, sealed) as Session | null)
      : null
    return session && endsAt(session) > now() ? session : null
  }

  const locked = async <T>(id: string, work: () => Promise<T>): Promise<T> => {
    const key = `${keyOf(id)}:lock`
    const holder = randomId()
    const giveUpAt = performance.now() + LOCK_PATIENCE
    while (!(await reach(redis.set(key, holder, "PX", LOCK_TIME, "NX")))) {
      if (performance.now() > giveUpAt) throw new UnavailableError("sessions")
      await pause()
    }
    try {
      return await work()
    } finally {
      await redis.eval(RELEASE, 1, key, holder).catch(() => undefined)
    }
  }

  return {
    /** Fails when Redis does not answer. */
    check: () => reach(redis.ping()),

    /** The id is new at every sign-in, and only the browser holds it. */
    async create(session: Session): Promise<string> {
      const id = randomId()
      await write(keyOf(id), session, "NX")
      return id
    },

    read,

    /**
     * Gives the session to `work`, one request at a time, and saves what it
     * returns: `null` ends the session. A session that ended meanwhile is never
     * written again.
     */
    change: (
      id: string,
      work: (session: Session) => Promise<Session | null> | Session | null,
    ): Promise<{ before: Session; after: Session | null } | null> =>
      locked(id, async () => {
        const before = await read(id)
        if (!before) return null
        const after = await work(before)
        if (!after) await reach(redis.del(keyOf(id)))
        else if (after !== before) await write(keyOf(id), after, "XX")
        return { before, after }
      }),
  }
}

export type SessionStore = ReturnType<typeof createSessionStore>
