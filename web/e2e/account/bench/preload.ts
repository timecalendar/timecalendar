import process from "node:process"

// Loaded before the built website and before our server (`node --import`), so
// that a test moves a clock instead of waiting for hours, or takes the login
// server away from one of them. They know nothing of it.

export interface World {
  /** Milliseconds from the real time. */
  clockOffset?: number
  isLoginServerAway?: boolean
}

const realNow = Date.now
const realFetch = globalThis.fetch
const loginServer = new URL(process.env.OIDC_ISSUER ?? "").origin
let world: Required<World> = { clockOffset: 0, isLoginServerAway: false }

Date.now = () => realNow() + world.clockOffset

globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (world.isLoginServerAway && url.origin === loginServer)
    return Promise.reject(new TypeError("fetch failed"))
  return realFetch(input, init)
}

process.on("message", (message: World) => {
  world = { ...world, ...message }
  process.send?.(world)
})
// A worker that Playwright stops cannot stop its servers, and the next one takes
// the same database.
process.on("disconnect", () => process.exit())
// The message channel alone must not keep the server alive.
process.channel?.unref()
