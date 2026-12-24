import type { RedisCommands } from "../sessionStore.server"

/** Redis for one test: a clock of the test's own, and it can go away. */
export function fakeRedis(now: () => number) {
  const values = new Map<string, { value: string; until: number }>()
  let isAway = false

  const answer = <T>(work: () => T): Promise<T> =>
    isAway
      ? Promise.reject(new Error("connect ECONNREFUSED redis://:secret@redis"))
      : Promise.resolve(work())
  const current = (key: string) => {
    const entry = values.get(key)
    return entry && entry.until > now() ? entry : undefined
  }

  const redis: RedisCommands = {
    ping: () => answer(() => "PONG"),
    get: (key) => answer(() => current(key)?.value ?? null),
    set: (key, value, _unit, milliseconds) =>
      answer(() => {
        if (current(key)) return null
        values.set(key, { value, until: now() + milliseconds })
        return "OK"
      }),
    // The only script: replaces or deletes a value that is still the same.
    eval: (_script, _keys, key = "", expected, next, milliseconds) =>
      answer(() => {
        if (current(key)?.value !== expected) return 0
        if (!next) return Number(values.delete(key))
        values.set(key, { value: next, until: now() + Number(milliseconds) })
        return 1
      }),
  }

  return {
    redis,
    leave: () => {
      isAway = true
    },
    comeBack: () => {
      isAway = false
    },
    /** Loses everything, like a Redis that starts empty. */
    empty: () => values.clear(),
    keys: () => [...values.keys()],
    /** All that somebody who reads Redis would see. */
    dump: () => JSON.stringify([...values]),
  }
}
