import type { ClientRequest, IncomingMessage, RequestOptions } from "node:http"
import { Attributes, Span } from "@opentelemetry/api"
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node"
import type { NodeSDKConfiguration } from "@opentelemetry/sdk-node"
import { classifyUpstreamDomain } from "./upstream-domain"

export const annotateOutgoingHttpSpan = (
  span: Pick<Span, "setAttribute">,
  request: Pick<ClientRequest, "host" | "protocol"> | RequestOptions,
) => {
  for (const [name, value] of Object.entries(
    sanitizedOutgoingHttpAttributes(request),
  )) {
    if (value !== undefined) span.setAttribute(name, value)
  }
}

export const sanitizedOutgoingHttpAttributes = (
  request: Pick<ClientRequest, "host" | "protocol"> | RequestOptions,
): Attributes => {
  const host = "hostname" in request ? request.hostname : request.host
  const protocol = request.protocol === "https:" ? "https:" : "http:"
  const upstream = classifyUpstreamDomain(`${protocol}//${host ?? ""}`)
  const safeUrl = `${protocol}//${upstream}/`

  return {
    // Override both legacy and stable HTTP semantic attributes before the span
    // starts. The instrumentation otherwise records the request-derived URL,
    // host, path, query, peer address, and user-agent by default.
    "http.url": safeUrl,
    "url.full": safeUrl,
    "http.target": "/",
    "url.path": "/",
    "url.query": "",
    "http.host": upstream,
    "net.peer.name": upstream,
    "net.peer.ip": "[redacted]",
    "server.address": upstream,
    "network.peer.address": "[redacted]",
    "http.user_agent": "[redacted]",
    "user_agent.original": "[redacted]",
    "peer.service": upstream,
    "upstream.domain": upstream,
  }
}

/**
 * The same bounded attributes for requests made with Node's global `fetch`,
 * which runs on undici and bypasses instrumentation-http. The request path can
 * carry a credential (the token of the feedback webhook), so it never reaches a
 * span. This hook must not throw: undici's instrumentation would then keep its
 * raw URL attributes.
 */
export const sanitizedOutgoingFetchAttributes = (request: {
  origin: string
}): Attributes => {
  let target: RequestOptions = { protocol: "https:" }
  try {
    const { protocol, hostname } = new URL(request.origin)
    target = { protocol, hostname }
  } catch {
    // An unparseable origin classifies as "invalid" below.
  }
  return sanitizedOutgoingHttpAttributes(target)
}

const isOutgoingHttpRequest = (
  request: ClientRequest | IncomingMessage,
): request is ClientRequest =>
  typeof (request as ClientRequest).getHeader === "function"

/**
 * Gives a server span the pattern of its route, like `/v1/calendars/:id`, and
 * never the address. The metrics of the requests get their `http_route` from it.
 * An address that no route answers has none.
 */
export const nameRoute = (
  span: Pick<Span, "setAttribute" | "updateName">,
  // Express writes the route that answered on the request of Node.
  request: Pick<IncomingMessage, "method"> & { route?: { path?: unknown } },
) => {
  const path = request.route?.path
  if (typeof path !== "string") return
  span.setAttribute("http.route", path)
  span.updateName(`${request.method} ${path}`)
}

export const createNodeInstrumentations =
  (): NodeSDKConfiguration["instrumentations"] => [
    getNodeAutoInstrumentations({
      "@opentelemetry/instrumentation-fs": { enabled: false },
      "@opentelemetry/instrumentation-express": { enabled: false },
      // HTTP spans retain the bounded upstream. Lower-level connect spans expose
      // the original destination hostname and add no causal layer of their own.
      "@opentelemetry/instrumentation-net": { enabled: false },
      "@opentelemetry/instrumentation-undici": {
        startSpanHook: sanitizedOutgoingFetchAttributes,
        // The peer address is recorded once request headers are sent, after
        // the start hook; the response hook is the first point to replace it.
        responseHook: (span) => {
          span.setAttribute("network.peer.address", "[redacted]")
        },
      },
      "@opentelemetry/instrumentation-http": {
        startOutgoingSpanHook: sanitizedOutgoingHttpAttributes,
        requestHook: (span, request) => {
          if (isOutgoingHttpRequest(request)) {
            annotateOutgoingHttpSpan(span, request)
          }
        },
        applyCustomAttributesOnSpan: (span, request) => {
          if (isOutgoingHttpRequest(request)) {
            annotateOutgoingHttpSpan(span, request)
          } else {
            nameRoute(span, request)
          }
        },
      },
    }),
  ]
