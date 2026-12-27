import dns from "node:dns"
import http from "node:http"
import https from "node:https"
import { isIP, LookupFunction } from "node:net"
import tls from "node:tls"
import { context } from "@opentelemetry/api"
import { suppressTracing } from "@opentelemetry/core"
import { AxiosAdapter, AxiosError, getAdapter } from "axios"
import { INTERMEDIATE_CERTIFICATES } from "modules/shared/http/intermediate-certificates"
import { openFirstConnection } from "modules/shared/http/first-connection"
import {
  ADDRESS_NOT_REACHABLE,
  LinkRefusedError,
  recordLinkRefusal,
} from "modules/shared/http/link-refusal"
import { addressRefusal } from "modules/shared/http/public-address"

export const MAX_LINK_REDIRECTS = 5

/**
 * Counted after decompression. An event takes about 600 bytes, so our heaviest
 * synthetic calendar (4,000 events, far above a real timetable) is about 2 MB.
 * 10 MB leaves a wide margin and still bounds what one link can make the
 * server hold in memory.
 */
export const MAX_LINK_BYTES = 10 * 1024 * 1024

// The resolver's own message holds the name, and would tell a missing name from
// a refused one. The code is enough to classify the failure.
const unresolved = (code?: string) =>
  Object.assign(new Error(ADDRESS_NOT_REACHABLE), { code })

// The socket connects to the addresses given here and never resolves the name
// again, so a name that changes after the check changes nothing.
export const lookupPublicAddress: LookupFunction = (
  hostname,
  options,
  callback,
) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(unresolved(error.code), "")
    if (addresses.length === 0) return callback(unresolved("ENOTFOUND"), "")
    for (const { address } of addresses) {
      const reason = addressRefusal(address)
      if (reason) return callback(new LinkRefusedError(reason), "")
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

type ConnectionCallback = Parameters<http.Agent["createConnection"]>[1]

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

class PublicHttpAgent extends http.Agent {
  constructor(private readonly signal: AbortSignal) {
    super({ keepAlive: false })
  }

  createConnection(
    options: http.ClientRequestArgs,
    callback?: ConnectionCallback,
  ) {
    if (refuseAddress(options.host, callback)) return undefined
    openFirstConnection(
      {
        signal: this.signal,
        host: options.host,
        lookup: lookupPublicAddress,
        open: (lookup) => super.createConnection({ ...options, lookup })!,
        readyEvent: "connect",
      },
      (error, connection) => callback?.(error, connection!),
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
  constructor(private readonly signal: AbortSignal) {
    super({ keepAlive: false })
  }

  createConnection(
    options: https.RequestOptions,
    callback?: ConnectionCallback,
  ) {
    if (refuseAddress(options.host, callback)) return undefined
    // The agent accepts the options of `tls.connect`, its types do not say so.
    const connection: https.RequestOptions & {
      secureContext: tls.SecureContext
    } = {
      ...options,
      secureContext: getSecureContext(),
    }
    openFirstConnection(
      {
        signal: this.signal,
        host: options.host,
        lookup: lookupPublicAddress,
        open: (lookup) => super.createConnection({ ...connection, lookup })!,
        // A blocked path can still let the first packets through.
        readyEvent: "secureConnect",
      },
      (error, opened) => callback?.(error, opened!),
    )
    return undefined
  }
}

// Without keep-alive each request, redirects included, opens a connection of
// its own and goes through the check. The agents live as long as one call: Node
// never forgets a destination whose connection was refused, so shared agents
// would grow with each refused link.
const createAgents = (signal: AbortSignal) => ({
  httpAgent: new PublicHttpAgent(signal),
  httpsAgent: new PublicHttpsAgent(signal),
})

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
  try {
    return await context.with(suppressTracing(context.active()), () =>
      getAdapter("http")({
        ...config,
        ...createAgents(signal),
        signal,
        onDownloadProgress: () => clearTimeout(timer),
        // A proxy from HTTP_PROXY would resolve the name in our place.
        proxy: false,
        maxRedirects: Math.min(
          config.maxRedirects ?? MAX_LINK_REDIRECTS,
          MAX_LINK_REDIRECTS,
        ),
        maxContentLength: MAX_LINK_BYTES,
        beforeRedirect: ({ protocol }: { protocol?: string }) => {
          if (protocol !== "http:" && protocol !== "https:")
            throw new LinkRefusedError("unsupported_scheme")
        },
      }),
    )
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
  }
}
