import type { Attributes } from "@opentelemetry/api"
import type { tracing } from "@opentelemetry/sdk-node"

/** Every attribute where an instrumentation writes the address of a request. */
const ADDRESSES = ["http.url", "http.target", "url.full", "url.path"]

const ID_IN_PATH = /(\/v1\/closed-accounts\/)[^/?#]+/gi

/** Puts the model of the route in place of the id of an account. */
export const cleanPaths = (attributes: Attributes): Attributes =>
  Object.fromEntries(
    ADDRESSES.flatMap((name) => {
      const value = attributes[name]
      if (typeof value !== "string") return []
      const clean = value.replace(ID_IN_PATH, "$1{id}")
      return clean === value ? [] : [[name, clean]]
    }),
  )

/**
 * Cleans a span when it is made. A processor and not a hook of the HTTP
 * instrumentation: the one of Nest writes the same address and has no hook.
 */
export const createPathCleaner = (): tracing.SpanProcessor => ({
  onStart: (span) => {
    span.setAttributes(cleanPaths(span.attributes))
  },
  onEnd: () => undefined,
  forceFlush: () => Promise.resolve(),
  shutdown: () => Promise.resolve(),
})
