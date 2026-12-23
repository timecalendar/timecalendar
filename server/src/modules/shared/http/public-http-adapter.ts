import dns from "node:dns"
import http from "node:http"
import https from "node:https"
import { isIP, LookupFunction } from "node:net"
import { AxiosAdapter, AxiosError, getAdapter } from "axios"
import {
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

// The socket connects to the addresses given here and never resolves the name
// again, so a name that changes after the check changes nothing.
const lookupPublicAddress: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "")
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
  createConnection(
    options: http.ClientRequestArgs,
    callback?: ConnectionCallback,
  ) {
    if (refuseAddress(options.host, callback)) return undefined
    return super.createConnection(
      { ...options, lookup: lookupPublicAddress },
      callback,
    )
  }
}

class PublicHttpsAgent extends https.Agent {
  createConnection(
    options: https.RequestOptions,
    callback?: ConnectionCallback,
  ) {
    if (refuseAddress(options.host, callback)) return undefined
    return super.createConnection(
      { ...options, lookup: lookupPublicAddress },
      callback,
    )
  }
}

// Without keep-alive each request, redirects included, opens a connection of
// its own and goes through the check.
const httpAgent = new PublicHttpAgent({ keepAlive: false })
const httpsAgent = new PublicHttpsAgent({ keepAlive: false })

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
 */
export const publicHttpAdapter: AxiosAdapter = async (config) => {
  try {
    return await getAdapter("http")({
      ...config,
      httpAgent,
      httpsAgent,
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
    })
  } catch (error) {
    const refusal = toRefusal(error)
    if (!refusal) throw error
    recordLinkRefusal(refusal.reason)
    throw refusal
  }
}
