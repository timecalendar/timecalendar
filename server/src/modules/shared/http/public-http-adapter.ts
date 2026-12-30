import { AsyncLocalStorage } from "node:async_hooks"
import http from "node:http"
import https from "node:https"
import { isIP } from "node:net"
import { Duplex } from "node:stream"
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
export const IDLE_SOCKET_TIMEOUT_MS = 15_000
const KEEP_ALIVE_TIMEOUT_BUFFER_MS = 1_000
const KEEP_ALIVE_AGENT_OPTIONS: http.AgentOptions = {
  keepAlive: true,
  maxSockets: 16,
  maxFreeSockets: 4,
  keepAliveMsecs: 15_000,
}
const IDLE_ORIGIN_TTL_MS = 60_000
const IDLE_SWEEP_INTERVAL_MS = 15_000

type ConnectionCallback = Parameters<http.Agent["createConnection"]>[1]

type RequestAttemptContext = {
  signal: AbortSignal
  reusedSocket: boolean
  receivedHeaders: boolean
}

/** Carries each request attempt's AbortSignal & socket reuse state into Agent hooks. */
const requestContextStorage = new AsyncLocalStorage<RequestAttemptContext>()

const NEVER_ABORTED_SIGNAL = new AbortController().signal

type InternalHttpAgentProto = {
  addRequest: (
    this: http.Agent,
    req: http.ClientRequest,
    ...rest: unknown[]
  ) => void
  createSocket: (
    this: http.Agent,
    req: http.ClientRequest,
    options: http.ClientRequestArgs,
    cb: (err: Error | null, socket?: Duplex) => void,
  ) => void
  removeSocket: (
    this: http.Agent,
    socket: Duplex,
    options: http.ClientRequestArgs,
  ) => void
}

const httpAgentProto = http.Agent.prototype as unknown as InternalHttpAgentProto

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

const setSocketTimeout = (socket: Duplex, timeoutMs: number) => {
  const timed = socket as Duplex & { setTimeout?: (ms: number) => void }
  if (typeof timed.setTimeout === "function") {
    timed.setTimeout(timeoutMs)
  }
}

const applyIdleSocketTimeout = (socket: Duplex): boolean => {
  let idleTimeout = IDLE_SOCKET_TIMEOUT_MS
  const res = (socket as { _httpMessage?: { res?: http.IncomingMessage } })
    ._httpMessage?.res
  const keepAliveHeader = res?.headers?.["keep-alive"]
  if (typeof keepAliveHeader === "string") {
    const hint = /(?:^|,)\s*timeout=(\d+)/i.exec(keepAliveHeader)?.[1]
    if (hint) {
      const serverHintMs =
        Number.parseInt(hint, 10) * 1000 - KEEP_ALIVE_TIMEOUT_BUFFER_MS
      if (serverHintMs <= 0) return false
      if (serverHintMs < idleTimeout) idleTimeout = serverHintMs
    }
  }
  setSocketTimeout(socket, idleTimeout)
  return true
}

interface PooledAgentLifecycle {
  hasVerifiedPublicConnection: boolean
  hadRefusal: boolean
  inFlightRequests: number
  retired: boolean
  onRefusal?: () => void
  onIdle?: () => void
  readonly sockets: NodeJS.ReadOnlyDict<unknown[]>
  readonly requests: NodeJS.ReadOnlyDict<unknown[]>
}

const hasNonEmptyEntries = (dict: NodeJS.ReadOnlyDict<unknown[]>): boolean => {
  for (const list of Object.values(dict)) {
    if (list && list.length > 0) return true
  }
  return false
}

const isAgentIdle = (agent: PooledAgentLifecycle): boolean =>
  agent.inFlightRequests === 0 &&
  !hasNonEmptyEntries(agent.sockets) &&
  !hasNonEmptyEntries(agent.requests)

const removeQueuedRequest = (
  agent: http.Agent,
  target: http.ClientRequest,
): boolean => {
  const requestsMap = agent.requests as Record<
    string,
    http.ClientRequest[] | undefined
  >
  for (const name of Object.keys(requestsMap)) {
    const queue = requestsMap[name]
    if (!queue) continue
    const idx = queue.indexOf(target)
    if (idx !== -1) {
      queue.splice(idx, 1)
      if (queue.length === 0) {
        delete requestsMap[name]
      }
      return true
    }
  }
  return false
}

const pruneDeadQueuedRequests = (
  agent: http.Agent,
  requestContexts: WeakMap<http.ClientRequest, RequestAttemptContext>,
): void => {
  const requestsMap = agent.requests as Record<
    string,
    http.ClientRequest[] | undefined
  >
  for (const name of Object.keys(requestsMap)) {
    const queue = requestsMap[name]
    if (!queue) continue
    for (let i = queue.length - 1; i >= 0; i--) {
      const queuedReq = queue[i]
      if (
        queuedReq.destroyed ||
        requestContexts.get(queuedReq)?.signal.aborted
      ) {
        queue.splice(i, 1)
      }
    }
    if (queue.length === 0) {
      delete requestsMap[name]
    }
  }
}

const normalizeAgentRequestOptions = (
  args: unknown[],
): http.ClientRequestArgs | undefined => {
  const [first, second, third] = args
  if (typeof first === "string") {
    return {
      host: first,
      port: typeof second === "number" ? second : undefined,
      localAddress: typeof third === "string" ? third : undefined,
    }
  }
  if (first && typeof first === "object") {
    return first
  }
  return undefined
}

const failRequestWithoutSocket = (req: http.ClientRequest, err: Error) => {
  const internal = req as unknown as {
    onSocket?: (socket: Duplex | null, error?: Error) => void
  }
  if (typeof internal.onSocket === "function") {
    internal.onSocket(null, err)
  } else {
    req.destroy(err)
  }
}

class PublicHttpAgent extends http.Agent implements PooledAgentLifecycle {
  hasVerifiedPublicConnection = false
  hadRefusal = false
  inFlightRequests = 0
  retired = false
  onRefusal?: () => void
  onIdle?: () => void

  private readonly requestContexts = new WeakMap<
    http.ClientRequest,
    RequestAttemptContext
  >()
  private readonly requestOptions = new WeakMap<
    http.ClientRequest,
    http.ClientRequestArgs
  >()
  private readonly usedSockets = new WeakSet<Duplex>()
  private activeConnectionSignal: AbortSignal | undefined

  constructor(
    options: http.AgentOptions,
    private readonly unpooledSignal?: AbortSignal,
  ) {
    super(options)
  }

  addRequest(req: http.ClientRequest, ...args: unknown[]): void {
    const ctx = requestContextStorage.getStore()
    const normalizedOptions = normalizeAgentRequestOptions(args)
    if (normalizedOptions) {
      this.requestOptions.set(req, normalizedOptions)
    }
    if (ctx) {
      this.requestContexts.set(req, ctx)
      req.once("response", () => {
        ctx.receivedHeaders = true
      })
      const onAbort = () => {
        if (removeQueuedRequest(this, req)) {
          if (this.retired && isAgentIdle(this)) {
            this.onIdle?.()
          }
        }
      }
      const cleanupAbort = () => {
        ctx.signal.removeEventListener("abort", onAbort)
      }
      if (ctx.signal.aborted) {
        onAbort()
      } else {
        ctx.signal.addEventListener("abort", onAbort, { once: true })
        req.once("close", cleanupAbort)
      }
      req.once("socket", (socket: Duplex) => {
        cleanupAbort()
        setSocketTimeout(socket, 0)
        if (this.usedSockets.has(socket) || req.reusedSocket) {
          ctx.reusedSocket = true
        }
        this.usedSockets.add(socket)
      })
    } else {
      req.once("socket", (socket: Duplex) => {
        this.usedSockets.add(socket)
      })
    }
    httpAgentProto.addRequest.call(this, req, ...args)
  }

  createSocket(
    req: http.ClientRequest,
    options: http.ClientRequestArgs,
    cb: (err: Error | null, socket?: Duplex) => void,
  ): void {
    const ctx = this.requestContexts.get(req)
    if (req.destroyed || ctx?.signal.aborted) {
      removeQueuedRequest(this, req)
      process.nextTick(() => {
        cb(new Error("The request was stopped"))
        this.scheduleQueuedSocketIfNeeded()
      })
      return
    }
    const owningSignal = ctx?.signal ?? this.unpooledSignal
    const prevSignal = this.activeConnectionSignal
    this.activeConnectionSignal = owningSignal
    const wrappedCb = (err: Error | null, socket?: Duplex) => {
      cb(err, socket)
      if (err && (req.destroyed || ctx?.signal.aborted)) {
        removeQueuedRequest(this, req)
        this.scheduleQueuedSocketIfNeeded()
      }
    }
    const invoke = () => {
      httpAgentProto.createSocket.call(this, req, options, wrappedCb)
    }
    try {
      if (ctx) {
        requestContextStorage.run(ctx, invoke)
      } else {
        invoke()
      }
    } finally {
      this.activeConnectionSignal = prevSignal
    }
  }

  removeSocket(socket: Duplex, options: http.ClientRequestArgs): void {
    pruneDeadQueuedRequests(this, this.requestContexts)
    httpAgentProto.removeSocket.call(this, socket, options)
    if (this.retired && isAgentIdle(this)) {
      this.onIdle?.()
    }
  }

  private scheduleQueuedSocketIfNeeded(): void {
    pruneDeadQueuedRequests(this, this.requestContexts)
    const requestsMap = this.requests as Record<
      string,
      http.ClientRequest[] | undefined
    >
    for (const name of Object.keys(requestsMap)) {
      const queue = requestsMap[name]
      if (!queue || queue.length === 0) continue
      const activeCount = this.sockets[name]?.length ?? 0
      const freeCount = this.freeSockets[name]?.length ?? 0
      if (activeCount + freeCount >= this.maxSockets) continue
      const nextReq = queue[0]
      const nextOptions = this.requestOptions.get(nextReq)
      if (!nextOptions) continue
      this.createSocket(nextReq, nextOptions, (err, socket) => {
        if (err) {
          failRequestWithoutSocket(nextReq, err)
          return
        }
        socket?.emit("free")
      })
      return
    }
  }

  keepSocketAlive(socket: Duplex): boolean {
    const keep = super.keepSocketAlive(socket) as unknown as boolean
    if (keep === false) return false
    return applyIdleSocketTimeout(socket)
  }

  reuseSocket(socket: Duplex, request: http.ClientRequest): void {
    super.reuseSocket(socket, request)
    setSocketTimeout(socket, 0)
    this.usedSockets.add(socket)
    const ctx = this.requestContexts.get(request)
    if (ctx) {
      ctx.reusedSocket = true
    }
  }

  createConnection(
    options: http.ClientRequestArgs,
    callback?: ConnectionCallback,
  ) {
    const signal =
      this.activeConnectionSignal ?? this.unpooledSignal ?? NEVER_ABORTED_SIGNAL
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

class PublicHttpsAgent extends https.Agent implements PooledAgentLifecycle {
  hasVerifiedPublicConnection = false
  hadRefusal = false
  inFlightRequests = 0
  retired = false
  onRefusal?: () => void
  onIdle?: () => void

  private readonly requestContexts = new WeakMap<
    http.ClientRequest,
    RequestAttemptContext
  >()
  private readonly requestOptions = new WeakMap<
    http.ClientRequest,
    http.ClientRequestArgs
  >()
  private readonly usedSockets = new WeakSet<Duplex>()
  private activeConnectionSignal: AbortSignal | undefined

  constructor(
    options: https.AgentOptions,
    private readonly unpooledSignal?: AbortSignal,
  ) {
    super(options)
  }

  addRequest(req: http.ClientRequest, ...args: unknown[]): void {
    const ctx = requestContextStorage.getStore()
    const normalizedOptions = normalizeAgentRequestOptions(args)
    if (normalizedOptions) {
      this.requestOptions.set(req, normalizedOptions)
    }
    if (ctx) {
      this.requestContexts.set(req, ctx)
      req.once("response", () => {
        ctx.receivedHeaders = true
      })
      const onAbort = () => {
        if (removeQueuedRequest(this, req)) {
          if (this.retired && isAgentIdle(this)) {
            this.onIdle?.()
          }
        }
      }
      const cleanupAbort = () => {
        ctx.signal.removeEventListener("abort", onAbort)
      }
      if (ctx.signal.aborted) {
        onAbort()
      } else {
        ctx.signal.addEventListener("abort", onAbort, { once: true })
        req.once("close", cleanupAbort)
      }
      req.once("socket", (socket: Duplex) => {
        cleanupAbort()
        setSocketTimeout(socket, 0)
        if (this.usedSockets.has(socket) || req.reusedSocket) {
          ctx.reusedSocket = true
        }
        this.usedSockets.add(socket)
      })
    } else {
      req.once("socket", (socket: Duplex) => {
        this.usedSockets.add(socket)
      })
    }
    httpAgentProto.addRequest.call(this, req, ...args)
  }

  createSocket(
    req: http.ClientRequest,
    options: http.ClientRequestArgs,
    cb: (err: Error | null, socket?: Duplex) => void,
  ): void {
    const ctx = this.requestContexts.get(req)
    if (req.destroyed || ctx?.signal.aborted) {
      removeQueuedRequest(this, req)
      process.nextTick(() => {
        cb(new Error("The request was stopped"))
        this.scheduleQueuedSocketIfNeeded()
      })
      return
    }
    const owningSignal = ctx?.signal ?? this.unpooledSignal
    const prevSignal = this.activeConnectionSignal
    this.activeConnectionSignal = owningSignal
    const wrappedCb = (err: Error | null, socket?: Duplex) => {
      cb(err, socket)
      if (err && (req.destroyed || ctx?.signal.aborted)) {
        removeQueuedRequest(this, req)
        this.scheduleQueuedSocketIfNeeded()
      }
    }
    const invoke = () => {
      httpAgentProto.createSocket.call(this, req, options, wrappedCb)
    }
    try {
      if (ctx) {
        requestContextStorage.run(ctx, invoke)
      } else {
        invoke()
      }
    } finally {
      this.activeConnectionSignal = prevSignal
    }
  }

  removeSocket(socket: Duplex, options: http.ClientRequestArgs): void {
    pruneDeadQueuedRequests(this, this.requestContexts)
    httpAgentProto.removeSocket.call(this, socket, options)
    if (this.retired && isAgentIdle(this)) {
      this.onIdle?.()
    }
  }

  private scheduleQueuedSocketIfNeeded(): void {
    pruneDeadQueuedRequests(this, this.requestContexts)
    const requestsMap = this.requests as Record<
      string,
      http.ClientRequest[] | undefined
    >
    for (const name of Object.keys(requestsMap)) {
      const queue = requestsMap[name]
      if (!queue || queue.length === 0) continue
      const activeCount = this.sockets[name]?.length ?? 0
      const freeCount = this.freeSockets[name]?.length ?? 0
      if (activeCount + freeCount >= this.maxSockets) continue
      const nextReq = queue[0]
      const nextOptions = this.requestOptions.get(nextReq)
      if (!nextOptions) continue
      this.createSocket(nextReq, nextOptions, (err, socket) => {
        if (err) {
          failRequestWithoutSocket(nextReq, err)
          return
        }
        socket?.emit("free")
      })
      return
    }
  }

  keepSocketAlive(socket: Duplex): boolean {
    const keep = super.keepSocketAlive(socket) as unknown as boolean
    if (keep === false) return false
    return applyIdleSocketTimeout(socket)
  }

  reuseSocket(socket: Duplex, request: http.ClientRequest): void {
    super.reuseSocket(socket, request)
    setSocketTimeout(socket, 0)
    this.usedSockets.add(socket)
    const ctx = this.requestContexts.get(request)
    if (ctx) {
      ctx.reusedSocket = true
    }
  }

  createConnection(
    options: https.RequestOptions,
    callback?: ConnectionCallback,
  ) {
    const signal =
      this.activeConnectionSignal ?? this.unpooledSignal ?? NEVER_ABORTED_SIGNAL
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

type PooledAgent = PublicHttpAgent | PublicHttpsAgent

type PooledOrigin = {
  key: string
  protocol: "http:" | "https:"
  hostname: string
  agent: PooledAgent
  lastUsedAt: number
}

// Bounded LRU of verified public origin keep-alive agents.
// An agent is ONLY admitted after a verified public connection succeeds;
// refused/errored candidate agents are never admitted and are destroyed
// immediately, avoiding Node's `agent.sockets` retention on refused hosts.
const originPool = new Map<string, PooledOrigin>()
const retiredAgents = new Set<PooledAgent>()
let idleSweepTimer: NodeJS.Timeout | null = null

const stopIdleSweep = () => {
  if (idleSweepTimer) {
    clearInterval(idleSweepTimer)
    idleSweepTimer = null
  }
}

const retireAgent = (agent: PooledAgent) => {
  agent.retired = true
  if (isAgentIdle(agent)) {
    retiredAgents.delete(agent)
    agent.destroy()
    return
  }
  retiredAgents.add(agent)
  agent.onIdle = () => {
    if (agent.retired && isAgentIdle(agent)) {
      retiredAgents.delete(agent)
      agent.destroy()
    }
  }
}

const evictOrigin = (originKey: string) => {
  const entry = originPool.get(originKey)
  if (!entry) return
  originPool.delete(originKey)
  retireAgent(entry.agent)
  if (originPool.size === 0) {
    stopIdleSweep()
  }
}

const ensureIdleSweep = () => {
  if (idleSweepTimer || originPool.size === 0) return
  idleSweepTimer = setInterval(() => {
    const cutoff = Date.now() - IDLE_ORIGIN_TTL_MS
    for (const [key, entry] of originPool) {
      if (entry.lastUsedAt <= cutoff && isAgentIdle(entry.agent)) {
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

const acquirePooledAgent = (
  originKey: string,
  hostname: string,
): PooledAgent | undefined => {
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
  entry.agent.inFlightRequests += 1
  return entry.agent
}

const releasePooledAgent = (agent: PooledAgent) => {
  agent.inFlightRequests = Math.max(0, agent.inFlightRequests - 1)
  if (agent.retired && isAgentIdle(agent)) {
    retiredAgents.delete(agent)
    agent.destroy()
  }
}

const admitPooledAgent = (
  originKey: string,
  protocol: "http:" | "https:",
  hostname: string,
  agent: PooledAgent,
): boolean => {
  if (originPool.has(originKey)) {
    return false
  }
  while (originPool.size >= MAX_POOLED_ORIGINS) {
    let idleKey: string | undefined
    for (const [key, entry] of originPool) {
      if (isAgentIdle(entry.agent)) {
        idleKey = key
        break
      }
    }
    if (!idleKey) {
      // All pooled origins currently have active requests or sockets: decline
      // pooling this origin rather than tearing down an in-flight download.
      return false
    }
    evictOrigin(idleKey)
  }
  agent.onRefusal = () => evictOrigin(originKey)
  agent.on("free", (socket: { unref: () => void }) => {
    socket.unref()
    if (agent.retired && isAgentIdle(agent)) {
      agent.onIdle?.()
    }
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
    entry.agent.retired = true
    entry.agent.destroy()
  }
  originPool.clear()
  for (const agent of retiredAgents) {
    agent.destroy()
  }
  retiredAgents.clear()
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
    for (const list of Object.values(entry.agent.sockets)) {
      if (list && list.length > 0) activeSocketKeys += 1
    }
    for (const list of Object.values(entry.agent.freeSockets)) {
      if (list && list.length > 0) freeSocketKeys += 1
    }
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

const isIdempotentMethod = (method?: string): boolean => {
  const upper = (method ?? "GET").toUpperCase()
  return upper === "GET" || upper === "HEAD"
}

const isStaleSocketResetError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false
  if (toRefusal(error)) return false
  if (error instanceof AxiosError && error.response !== undefined) {
    return false
  }
  const code = (error as { code?: unknown }).code
  return (
    code === "ECONNRESET" ||
    code === "EPIPE" ||
    error.message === "socket hang up"
  )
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
  const deadline = config.timeout ? Date.now() + config.timeout : undefined
  const timer =
    config.timeout &&
    setTimeout(() => {
      isLate = true
      call.abort()
    }, config.timeout)

  const origin = getOriginInfo(config)
  const pooledAgent = origin
    ? acquirePooledAgent(origin.key, origin.hostname)
    : undefined

  let candidateAgent: PooledAgent | undefined
  const ephemeralAgents: Array<http.Agent | https.Agent> = []

  let httpAgent: http.Agent
  let httpsAgent: https.Agent

  if (origin?.protocol === "https:") {
    httpAgent = new PublicHttpAgent({ keepAlive: false }, signal)
    ephemeralAgents.push(httpAgent)
    if (pooledAgent instanceof PublicHttpsAgent) {
      httpsAgent = pooledAgent
    } else {
      candidateAgent = new PublicHttpsAgent(KEEP_ALIVE_AGENT_OPTIONS)
      httpsAgent = candidateAgent
    }
  } else if (origin?.protocol === "http:") {
    httpsAgent = new PublicHttpsAgent({ keepAlive: false }, signal)
    ephemeralAgents.push(httpsAgent)
    if (pooledAgent instanceof PublicHttpAgent) {
      httpAgent = pooledAgent
    } else {
      candidateAgent = new PublicHttpAgent(KEEP_ALIVE_AGENT_OPTIONS)
      httpAgent = candidateAgent
    }
  } else {
    httpAgent = new PublicHttpAgent({ keepAlive: false }, signal)
    httpsAgent = new PublicHttpsAgent({ keepAlive: false }, signal)
    ephemeralAgents.push(httpAgent, httpsAgent)
  }

  let didRedirect = false

  const executeAttempt = (
    attemptHttpAgent: http.Agent,
    attemptHttpsAgent: https.Agent,
    attemptCtx: RequestAttemptContext,
    attemptTimeout?: number,
  ) =>
    requestContextStorage.run(attemptCtx, () =>
      context.with(suppressTracing(context.active()), () =>
        getAdapter("http")({
          ...config,
          ...(attemptTimeout !== undefined ? { timeout: attemptTimeout } : {}),
          httpAgent: attemptHttpAgent,
          httpsAgent: attemptHttpsAgent,
          signal,
          onDownloadProgress: () => clearTimeout(timer),
          // A proxy from HTTP_PROXY would resolve the name in our place.
          proxy: false,
          maxRedirects: Math.min(
            config.maxRedirects ?? MAX_LINK_REDIRECTS,
            MAX_LINK_REDIRECTS,
          ),
          maxContentLength: MAX_LINK_BYTES,
          beforeRedirect: (options, responseDetails, requestDetails) => {
            const protocol: unknown = options.protocol
            if (protocol !== "http:" && protocol !== "https:")
              throw new LinkRefusedError("unsupported_scheme")
            didRedirect = true
            // Every redirect hop (cross-origin or same-origin) gets a fresh
            // non-pooled agent so DNS and addressRefusal always run again.
            const redirectOptions = options as {
              agent?: http.Agent | https.Agent
              agents?: { http?: http.Agent; https?: https.Agent }
            }
            if (protocol === "https:") {
              const redirectAgent = new PublicHttpsAgent(
                { keepAlive: false },
                signal,
              )
              ephemeralAgents.push(redirectAgent)
              redirectOptions.agent = redirectAgent
              if (redirectOptions.agents)
                redirectOptions.agents.https = redirectAgent
            } else {
              const redirectAgent = new PublicHttpAgent(
                { keepAlive: false },
                signal,
              )
              ephemeralAgents.push(redirectAgent)
              redirectOptions.agent = redirectAgent
              if (redirectOptions.agents)
                redirectOptions.agents.http = redirectAgent
            }
            config.beforeRedirect?.(options, responseDetails, requestDetails)
          },
        }),
      ),
    )

  try {
    const attemptCtx: RequestAttemptContext = {
      signal,
      reusedSocket: false,
      receivedHeaders: false,
    }
    let response: Awaited<ReturnType<typeof executeAttempt>>
    try {
      response = await executeAttempt(httpAgent, httpsAgent, attemptCtx)
    } catch (error) {
      const remainingTimeout =
        deadline !== undefined ? deadline - Date.now() : undefined
      const canRetryStaleSocket =
        Boolean(pooledAgent) &&
        attemptCtx.reusedSocket &&
        !attemptCtx.receivedHeaders &&
        !didRedirect &&
        isIdempotentMethod(config.method) &&
        !caller?.aborted &&
        !isLate &&
        !signal.aborted &&
        (remainingTimeout === undefined || remainingTimeout > 0) &&
        isStaleSocketResetError(error)

      if (!canRetryStaleSocket) {
        throw error
      }

      const retryHttpAgent = new PublicHttpAgent({ keepAlive: false }, signal)
      const retryHttpsAgent = new PublicHttpsAgent({ keepAlive: false }, signal)
      ephemeralAgents.push(retryHttpAgent, retryHttpsAgent)
      const retryCtx: RequestAttemptContext = {
        signal,
        reusedSocket: false,
        receivedHeaders: false,
      }
      response = await executeAttempt(
        retryHttpAgent,
        retryHttpsAgent,
        retryCtx,
        remainingTimeout,
      )
    }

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
    if (pooledAgent) {
      releasePooledAgent(pooledAgent)
    }
    if (candidateAgent) {
      candidateAgent.destroy()
    }
    for (let i = 0; i < ephemeralAgents.length; i++) {
      ephemeralAgents[i].destroy()
    }
  }
}
