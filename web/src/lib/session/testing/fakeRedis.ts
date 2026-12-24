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
    set: (key, value, _unit, milliseconds, condition) =>
      answer(() => {
        if ((condition === "XX") !== (current(key) !== undefined)) return null
        values.set(key, { value, until: now() + milliseconds })
        return "OK"
      }),
    del: (key) => answer(() => Number(values.delete(key))),
    // The only script: releases a lock that is still its holder's.
    eval: (_script, _keys, key = "", holder) =>
      answer(() =>
        current(key)?.value === holder ? Number(values.delete(key)) : 0,
      ),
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
