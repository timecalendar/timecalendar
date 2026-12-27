import { isIP, LookupFunction } from "node:net"
import { Duplex } from "node:stream"
import { TLSSocket } from "node:tls"
import meter from "config/observability/meter"

/**
 * The time a connection gets before another one starts beside it. A good one
 * takes under 200 ms to a school in France, under 600 ms to the farthest one.
 */
export const NEXT_CONNECTION_DELAY_MS = 800
export const MAX_CONNECTIONS = 4

const rescues = meter.createCounter("calendar_link_rescue_total", {
  description:
    "Connections to a school that only opened after another try, by try",
  unit: "{connections}",
})

type FirstConnectionOptions = {
  host: string | null | undefined
  lookup: LookupFunction
  /** Starts one connection, which finds its address with this lookup. */
  open: (lookup: LookupFunction) => Duplex
  /** The event of a connection that can carry a request. */
  readyEvent: "connect" | "secureConnect"
  /** Ends the search. It has no time limit of its own. */
  signal: AbortSignal
}

/** The school answered, with a certificate we refuse: others would do the same. */
const isRefusedCertificate = (connection: Duplex) =>
  connection instanceof TLSSocket && !!connection.authorizationError

/**
 * Gives the first connection that is ready, out of a few started one after the
 * other.
 *
 * Between our host and the French universities, some network paths lose most of
 * what they carry. The path depends on the port of our side: a connection on a
 * bad one stays blocked however long we wait, and a new one mostly gets another
 * path. In December 2026, one connection in five was blocked.
 *
 * The name is resolved and checked once, for all of them. An error with no
 * other connection under way is final, as with a single one.
 */
export const openFirstConnection = (
  { host, lookup, open, readyEvent, signal }: FirstConnectionOptions,
  callback: (error: Error | null, connection?: Duplex) => void,
) => {
  const pending = new Set<Duplex>()
  let started = 0
  let isDone = false
  let nextTimer: NodeJS.Timeout | undefined

  const finish = (error: Error | null, winner?: Duplex) => {
    if (isDone) return
    isDone = true
    clearTimeout(nextTimer)
    signal.removeEventListener("abort", onAbort)
    for (const connection of pending)
      if (connection !== winner) connection.destroy()
    callback(error, winner)
  }
  const onAbort = () => finish(new Error("The request was stopped"))

  const planNext = () => {
    if (isDone || started >= MAX_CONNECTIONS) return
    nextTimer = setTimeout(() => {
      start()
      planNext()
    }, NEXT_CONNECTION_DELAY_MS)
  }

  let answer: Parameters<Parameters<LookupFunction>[2]> | undefined
  const lookupOnce: LookupFunction = (hostname, options, resolve) => {
    if (answer) return resolve(...answer)
    lookup(hostname, options, (...result) => {
      answer = result
      // A slow name server is no reason to connect twice.
      if (!result[0]) planNext()
      resolve(...result)
    })
  }

  const start = () => {
    const rank = ++started
    let connection: Duplex
    try {
      connection = open(lookupOnce)
    } catch (error) {
      if (pending.size === 0) finish(error as Error)
      return
    }
    pending.add(connection)
    connection.once(readyEvent, () => {
      if (!isDone && rank > 1) rescues.add(1, { try: rank })
      finish(null, connection)
    })
    // Never removed: the request adds its own listener a moment after it gets
    // the connection, and an error without any listener stops the server.
    connection.on("error", (error: Error) => {
      pending.delete(connection)
      if (pending.size === 0 || isRefusedCertificate(connection)) finish(error)
    })
  }

  // A redirect can come just as the request stops.
  if (signal.aborted) return process.nextTick(onAbort)
  signal.addEventListener("abort", onAbort, { once: true })
  start()
  // An IP address needs no lookup.
  if (host && isIP(host)) planNext()
}
