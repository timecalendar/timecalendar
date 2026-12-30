import { AsyncLocalStorage } from "node:async_hooks"
import http from "node:http"
import https from "node:https"
import { isIP } from "node:net"
import tls from "node:tls"
import { context } from "@opentelemetry/api"
import { suppressTracing } from "@opentelemetry/core"
import {
  AxiosAdapter,
  AxiosError,
  getAdapter,
  InternalAxiosRequestConfig,
} from "axios"
import { INTERMEDIATE_CERTIFICATES } from "modules/shared/http/intermediate-certificates"
import { openFirstConnection } from "modules/shared/http/first-connection"
import {
  LinkRefusedError,
  recordLinkRefusal,
} from "modules/shared/http/link-refusal"
import { addressRefusal } from "modules/shared/http/public-address"
import { lookupPublicAddress } from "modules/shared/http/public-lookup"

export const MAX_LINK_REDIRECTS = 5

/**
 * Counted after decompression. An event takes about 600 bytes, so our heaviest
 * synthetic calendar (4,000 events, far above a real timetable) is about 2 MB.
 * 10 MB leaves a wide margin and still bounds what one link can make the
 * server hold in memory.
 */
export const MAX_LINK_BYTES = 10 * 1024 * 1024

export const MAX_POOLED_ORIGINS = 128
const KEEP_ALIVE_AGENT_OPTIONS: http.AgentOptions = {
  keepAlive: true,
  maxSockets: 16,
  maxFreeSockets: 4,
  keepAliveMsecs: 15_000,
}
const IDLE_ORIGIN_TTL_MS = 60_000
const IDLE_SWEEP_INTERVAL_MS = 15_000

type ConnectionCallback = Parameters<http.Agent["createConnection"]>[1]

/** Carries each request's AbortSignal into pooled agent `createConnection` calls. */
const requestSignalStorage = new AsyncLocalStorage<AbortSignal>()

// An IP address in the link never goes through a lookup: check it here.
const refuseAddress = (
  host: string | null | undefined,
  callback: ConnectionCallback,
) => {
  const reason = host && isIP(host) ? addressRefusal(host) : undefined
  if (!reason) return false
  process.nextTick(() => callback?.(new LinkRefusedError(reason), undefined!))
  return true
}

const isIpCurrentlyRefused = (hostname: string): boolean => {
  const bare =
    hostname.startsWith("[") && hostname.endsWith("]")
      ? hostname.slice(1, -1)
      : hostname
  return isIP(bare) !== 0 && Boolean(addressRefusal(bare))
}

class PublicHttpAgent extends http.Agent {
  hasVerifiedPublicConnection = false
  hadRefusal = false
  onRefusal?: () => void

  constructor(
    options: http.AgentOptions,
    private readonly fallbackSignal: AbortSignal,
  ) {
    super(options)
  }

  createConnection(
    options: http.ClientRequestArgs,
    callback?: ConnectionCallback,
  ) {
    const signal = requestSignalStorage.getStore() ?? this.fallbackSignal
    if (refuseAddress(options.host, callback)) {
      this.hadRefusal = true
      this.onRefusal?.()
      return undefined
    }
    openFirstConnection(
      {
        signal,
        host: options.host,
        lookup: (...query) => lookupPublicAddress(...query, signal),
        open: (lookup) => super.createConnection({ ...options, lookup })!,
        readyEvent: "connect",
      },
      (error, connection) => {
        if (!error && connection) {
          this.hasVerifiedPublicConnection = true
        } else if (error instanceof LinkRefusedError) {
          this.hadRefusal = true
          this.onRefusal?.()
        }
        callback?.(error, connection!)
      },
    )
    return undefined
  }
}

// `ca` replaces the default list, so the list has to come with it. Reading it
// takes a while: do it once, at the first https link.
let secureContext: tls.SecureContext | undefined
const getSecureContext = () =>
  (secureContext ??= tls.createSecureContext({
    ca: [...tls.getCACertificates("default"), ...INTERMEDIATE_CERTIFICATES],
  }))

class PublicHttpsAgent extends https.Agent {
  hasVerifiedPublicConnection = false
  hadRefusal = false
  onRefusal?: () => void

  constructor(
    options: https.AgentOptions,
    private readonly fallbackSignal: AbortSignal,
  ) {
    super(options)
  }

  createConnection(
    options: https.RequestOptions,
    callback?: ConnectionCallback,
  ) {
    const signal = requestSignalStorage.getStore() ?? this.fallbackSignal
    if (refuseAddress(options.host, callback)) {
      this.hadRefusal = true
      this.onRefusal?.()
      return undefined
    }
    // The agent accepts the options of `tls.connect`, its types do not say so.
    const connection: https.RequestOptions & {
      secureContext: tls.SecureContext
    } = {
      ...options,
      secureContext: getSecureContext(),
    }
    openFirstConnection(
      {
        signal,
        host: options.host,
        lookup: (...query) => lookupPublicAddress(...query, signal),
        open: (lookup) => super.createConnection({ ...connection, lookup })!,
        // A blocked path can still let the first packets through.
        readyEvent: "secureConnect",
      },
      (error, opened) => {
        if (!error && opened) {
          this.hasVerifiedPublicConnection = true
        } else if (error instanceof LinkRefusedError) {
          this.hadRefusal = true
          this.onRefusal?.()
        }
        callback?.(error, opened!)
      },
    )
    return undefined
  }
}

type PooledOrigin = {
  key: string
  protocol: "http:" | "https:"
  hostname: string
  agent: PublicHttpAgent | PublicHttpsAgent
  lastUsedAt: number
}

// Bounded LRU of verified public origin keep-alive agents.
// An agent is ONLY admitted after a verified public connection succeeds;
// refused/errored candidate agents are never admitted and are destroyed
// immediately, avoiding Node's `agent.sockets` retention on refused hosts.
const originPool = new Map<string, PooledOrigin>()
let idleSweepTimer: NodeJS.Timeout | null = null

const stopIdleSweep = () => {
  if (idleSweepTimer) {
    clearInterval(idleSweepTimer)
    idleSweepTimer = null
  }
}

const evictOrigin = (originKey: string) => {
  const entry = originPool.get(originKey)
  if (!entry) return
  originPool.delete(originKey)
  entry.agent.destroy()
  if (originPool.size === 0) {
    stopIdleSweep()
  }
}

const ensureIdleSweep = () => {
  if (idleSweepTimer || originPool.size === 0) return
  idleSweepTimer = setInterval(() => {
    const cutoff = Date.now() - IDLE_ORIGIN_TTL_MS
    for (const [key, entry] of originPool) {
      if (
        entry.lastUsedAt <= cutoff &&
        Object.keys(entry.agent.sockets).length === 0
      ) {
        evictOrigin(key)
      }
    }
  }, IDLE_SWEEP_INTERVAL_MS)
  idleSweepTimer.unref()
}

const getOriginInfo = (
  config: InternalAxiosRequestConfig,
): { key: string; protocol: "http:" | "https:"; hostname: string } | null => {
  if (!config.url) return null
  try {
    const parsed = config.baseURL
      ? new URL(config.url, config.baseURL)
      : new URL(config.url)
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      !parsed.host
    ) {
      return null
    }
    return {
      key: `${parsed.protocol}//${parsed.host}`,
      protocol: parsed.protocol,
      hostname: parsed.hostname,
    }
  } catch {
    return null
  }
}

const getPooledAgent = (
  originKey: string,
  hostname: string,
): PublicHttpAgent | PublicHttpsAgent | undefined => {
  const entry = originPool.get(originKey)
  if (!entry) return undefined
  if (isIpCurrentlyRefused(hostname)) {
    evictOrigin(originKey)
    return undefined
  }
  // LRU refresh
  originPool.delete(originKey)
  entry.lastUsedAt = Date.now()
  originPool.set(originKey, entry)
  return entry.agent
}

const admitPooledAgent = (
  originKey: string,
  protocol: "http:" | "https:",
  hostname: string,
  agent: PublicHttpAgent | PublicHttpsAgent,
): boolean => {
  if (originPool.has(originKey)) {
    return false
  }
  while (originPool.size >= MAX_POOLED_ORIGINS) {
    const oldest = originPool.keys().next()
    if (oldest.done) break
    evictOrigin(oldest.value)
  }
  agent.onRefusal = () => evictOrigin(originKey)
  agent.on("free", (socket: { unref: () => void }) => {
    socket.unref()
  })
  // Unref any socket that already became free before admission.
  for (const sockets of Object.values(agent.freeSockets)) {
    if (!sockets) continue
    for (const socket of sockets) {
      socket.unref()
    }
  }
  originPool.set(originKey, {
    key: originKey,
    protocol,
    hostname,
    agent,
    lastUsedAt: Date.now(),
  })
  ensureIdleSweep()
  return true
}

/** Destroys all pooled keep-alive agents and idle sockets (e.g. on shutdown). */
export const destroyPublicHttpPool = () => {
  stopIdleSweep()
  for (const entry of originPool.values()) {
    entry.agent.destroy()
  }
  originPool.clear()
}

// Allow test harnesses (`setup-tests.ts`) to flush pooled sockets between tests
// without eagerly importing this module before per-file `jest.mock(...)` calls.
const TEST_CLEANUP_KEY = "__timecalendarDestroyPublicHttpPools"
if (process.env.NODE_ENV === "test") {
  const g = globalThis as unknown as Record<string, Set<() => void> | undefined>
  ;(g[TEST_CLEANUP_KEY] ??= new Set()).add(destroyPublicHttpPool)
}

/** Diagnostic snapshot of the keep-alive pool for tests and verification. */
export const getPublicHttpPoolStats = () => {
  let activeSocketKeys = 0
  let freeSocketKeys = 0
  for (const entry of originPool.values()) {
    activeSocketKeys += Object.keys(entry.agent.sockets).length
    freeSocketKeys += Object.keys(entry.agent.freeSockets).length
  }
  return {
    pooledOrigins: originPool.size,
    activeSocketKeys,
    freeSocketKeys,
  }
}

const toRefusal = (error: unknown): LinkRefusedError | undefined => {
  let cause = error
  while (cause instanceof Error) {
    if (cause instanceof LinkRefusedError) return cause
    cause = (cause as { cause?: unknown }).cause
  }
  if (!(error instanceof AxiosError)) return undefined
  if (error.code === "ERR_FR_TOO_MANY_REDIRECTS")
    return new LinkRefusedError("too_many_redirects")
  // axios gives this failure no code of its own.
  if (error.message.startsWith("maxContentLength size of"))
    return new LinkRefusedError("too_large")
  return undefined
}

/**
 * axios adapter for a link that comes from outside: it only connects to public
 * addresses, at the first request and at each redirect. Use it for every
 * address a student can choose. A refusal rejects with a LinkRefusedError.
 *
 * Verified public origins reuse an origin-keyed keep-alive agent pool (bounded
 * LRU) while redirects always use a fresh non-pooled agent so DNS and
 * `addressRefusal` are re-evaluated on every redirect hop. Refused or errored
 * candidate agents are destroyed immediately and never admitted to the pool.
 *
 * Automatic DNS and HTTP spans are off inside: they record the addresses and
 * the raw error messages. The caller's own spans and all metrics stay.
 */
export const publicHttpAdapter: AxiosAdapter = async (config) => {
  const caller = config.signal as AbortSignal | undefined
  const call = new AbortController()
  const signal = caller ? AbortSignal.any([caller, call.signal]) : call.signal
  // axios counts from the moment the request has a connection. This also counts
  // the time to get one, and like axios it lets a long file finish.
  let isLate = false
  const timer =
    config.timeout &&
    setTimeout(() => {
      isLate = true
      call.abort()
    }, config.timeout)

  const origin = getOriginInfo(config)
  const pooledAgent = origin
    ? getPooledAgent(origin.key, origin.hostname)
    : undefined

  let candidateAgent: PublicHttpAgent | PublicHttpsAgent | undefined
  const ephemeralAgents: Array<http.Agent | https.Agent> = []

  let httpAgent: http.Agent
  let httpsAgent: https.Agent

  if (origin?.protocol === "https:") {
    httpAgent = new PublicHttpAgent({ keepAlive: false }, signal)
    ephemeralAgents.push(httpAgent)
    if (pooledAgent instanceof PublicHttpsAgent) {
      httpsAgent = pooledAgent
    } else {
      candidateAgent = new PublicHttpsAgent(KEEP_ALIVE_AGENT_OPTIONS, signal)
      httpsAgent = candidateAgent
    }
  } else if (origin?.protocol === "http:") {
    httpsAgent = new PublicHttpsAgent({ keepAlive: false }, signal)
    ephemeralAgents.push(httpsAgent)
    if (pooledAgent instanceof PublicHttpAgent) {
      httpAgent = pooledAgent
    } else {
      candidateAgent = new PublicHttpAgent(KEEP_ALIVE_AGENT_OPTIONS, signal)
      httpAgent = candidateAgent
    }
  } else {
    httpAgent = new PublicHttpAgent({ keepAlive: false }, signal)
    httpsAgent = new PublicHttpsAgent({ keepAlive: false }, signal)
    ephemeralAgents.push(httpAgent, httpsAgent)
  }

  let didRedirect = false

  try {
    const response = await requestSignalStorage.run(signal, () =>
      context.with(suppressTracing(context.active()), () =>
        getAdapter("http")({
          ...config,
          httpAgent,
          httpsAgent,
          signal,
          onDownloadProgress: () => clearTimeout(timer),
          // A proxy from HTTP_PROXY would resolve the name in our place.
          proxy: false,
          maxRedirects: Math.min(
            config.maxRedirects ?? MAX_LINK_REDIRECTS,
            MAX_LINK_REDIRECTS,
          ),
          maxContentLength: MAX_LINK_BYTES,
          beforeRedirect: (options: {
            protocol?: string
            agent?: http.Agent | https.Agent
            agents?: { http?: http.Agent; https?: https.Agent }
          }) => {
            if (options.protocol !== "http:" && options.protocol !== "https:")
              throw new LinkRefusedError("unsupported_scheme")
            didRedirect = true
            // Every redirect hop (cross-origin or same-origin) gets a fresh
            // non-pooled agent so DNS and addressRefusal always run again.
            if (options.protocol === "https:") {
              const redirectAgent = new PublicHttpsAgent(
                { keepAlive: false },
                signal,
              )
              ephemeralAgents.push(redirectAgent)
              options.agent = redirectAgent
              if (options.agents) options.agents.https = redirectAgent
            } else {
              const redirectAgent = new PublicHttpAgent(
                { keepAlive: false },
                signal,
              )
              ephemeralAgents.push(redirectAgent)
              options.agent = redirectAgent
              if (options.agents) options.agents.http = redirectAgent
            }
          },
        }),
      ),
    )

    if (
      candidateAgent &&
      origin &&
      !didRedirect &&
      candidateAgent.hasVerifiedPublicConnection &&
      !candidateAgent.hadRefusal
    ) {
      const admitted = admitPooledAgent(
        origin.key,
        origin.protocol,
        origin.hostname,
        candidateAgent,
      )
      if (admitted) {
        candidateAgent = undefined
      }
    } else if (pooledAgent && origin) {
      const entry = originPool.get(origin.key)
      if (entry) entry.lastUsedAt = Date.now()
    }

    return response
  } catch (error) {
    if (isLate && !caller?.aborted)
      throw new AxiosError("The school took too long", AxiosError.ECONNABORTED)
    const refusal = toRefusal(error)
    if (!refusal) throw error
    recordLinkRefusal(refusal.reason)
    throw refusal
  } finally {
    clearTimeout(timer)
    // Closes the connections that a stopped request leaves under way.
    call.abort()
    if (candidateAgent) {
      candidateAgent.destroy()
    }
    for (let i = 0; i < ephemeralAgents.length; i++) {
      ephemeralAgents[i].destroy()
    }
  }
}
