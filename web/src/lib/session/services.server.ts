import { Redis } from "ioredis"
import { createLoginServer, type LoginServer } from "./loginServer.server"
import { createSessionStore } from "./sessionStore.server"
import { readSessionSettings, type SessionSettings } from "./settings.server"
import { createWebSessions, type WebSessions } from "./webSessions.server"

export interface SessionServices {
  settings: SessionSettings
  loginServer: LoginServer
  sessions: WebSessions
  now: () => number
}

/** A visitor never waits longer for a Redis that is away. */
const REDIS_TIMEOUT = 2000

const connect = (url: string) => {
  const redis = new Redis(url, {
    connectTimeout: REDIS_TIMEOUT,
    commandTimeout: REDIS_TIMEOUT,
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt) => Math.min(attempt * 200, REDIS_TIMEOUT),
  })
  // Without this listener, Node would stop at the first lost connection. The
  // text of the error can hold the address, so it goes nowhere.
  redis.on("error", () => undefined)
  // It closes a connection that nobody uses, and the next one opens at once: it
  // is away only when that one fails too.
  let losses = 0
  redis.on("close", () => {
    losses += 1
    if (losses === 2) console.error("The Redis of the web sessions is away")
  })
  redis.on("ready", () => {
    losses = 0
  })
  return redis
}

const createServices = (settings: SessionSettings): SessionServices => {
  const now = () => Date.now()
  const loginServer = createLoginServer(settings, now)
  const store = createSessionStore({
    redis: connect(settings.redisUrl),
    prefix: settings.redisPrefix,
    sealingKey: settings.sealingKey,
    now,
  })
  return {
    settings,
    loginServer,
    sessions: createWebSessions({ store, loginServer, now }),
    now,
  }
}

let services: SessionServices | null | undefined

/**
 * `null` without the settings of a sign-in. Nothing is connected before the
 * first request that needs a session.
 */
export const getSessionServices = (): SessionServices | null => {
  if (services === undefined) {
    const settings = readSessionSettings()
    services = settings && createServices(settings)
  }
  return services
}
