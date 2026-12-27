import dns from "node:dns"
import { LookupFunction } from "node:net"
import meter from "config/observability/meter"
import {
  ADDRESS_NOT_REACHABLE,
  LinkRefusedError,
} from "modules/shared/http/link-refusal"
import { addressRefusal } from "modules/shared/http/public-address"

/** The time a lookup gets before we do something else about the name. */
export const SLOW_LOOKUP_MS = 500
const MAX_LOOKUPS = 3
const KNOWN_ADDRESS_MAX_AGE_MS = 24 * 60 * 60 * 1000
const MAX_KNOWN_NAMES = 1_000

const knownAddressUses = meter.createCounter(
  "calendar_link_known_address_total",
  {
    description:
      "Lookups answered with the last known address of a school, by reason",
    unit: "{lookups}",
  },
)

type Known = { addresses: dns.LookupAddress[]; at: number }

// Oldest answer first. Holds only addresses that passed the check.
const known = new Map<string, Known>()

const remember = (hostname: string, addresses: dns.LookupAddress[]) => {
  known.set(hostname, { addresses, at: Date.now() })
  const [oldest] = known.keys()
  if (known.size > MAX_KNOWN_NAMES) known.delete(oldest)
}

const recall = (hostname: string) => {
  const entry = known.get(hostname)
  return entry && Date.now() - entry.at < KNOWN_ADDRESS_MAX_AGE_MS
    ? entry.addresses
    : undefined
}

// The resolver's own message holds the name, and would tell a missing name from
// a refused one. The code is enough to classify the failure.
const unresolved = (code?: string) =>
  Object.assign(new Error(ADDRESS_NOT_REACHABLE), { code })

/**
 * Finds the addresses of a name and refuses the ones that are not public. The
 * socket connects to the addresses given here and never resolves the name
 * again, so a name that changes after the check changes nothing.
 *
 * The name servers of some schools lose the questions of our host: in December
 * 2026, one new lookup in three took 2 to 4 seconds for one of them. The last
 * good answer replaces a slow lookup, or one that failed for the moment. Without
 * one, the same question asked again mostly gets its answer at once. Only then:
 * each lookup holds one of the few threads of the process until it ends.
 *
 * A name that no longer exists, or now leads to a refused address, still fails.
 */
export const lookupPublicAddress = (
  hostname: string,
  options: dns.LookupOptions,
  callback: Parameters<LookupFunction>[2],
  signal?: AbortSignal,
) => {
  let isAnswered = false
  let started = 0
  let pending = 0

  const answer = (error: Error | null, addresses: dns.LookupAddress[] = []) => {
    if (isAnswered) return
    isAnswered = true
    clearInterval(timer)
    if (error) callback(error, "")
    else if (options.all) callback(null, addresses)
    else callback(null, addresses[0].address, addresses[0].family)
  }
  const answerWithKnown = (reason: "slow" | "failed") => {
    const addresses = recall(hostname)
    if (isAnswered || !addresses) return
    knownAddressUses.add(1, { reason })
    answer(null, addresses)
  }

  const ask = () => {
    started++
    pending++
    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
      pending--
      // The name server had a problem: this says nothing about the name.
      if (error?.code === "EAI_AGAIN") {
        answerWithKnown("failed")
        if (pending > 0) return
      } else known.delete(hostname)
      if (error) return answer(unresolved(error.code))
      if (addresses.length === 0) return answer(unresolved("ENOTFOUND"))
      for (const { address } of addresses) {
        const reason = addressRefusal(address)
        if (reason) return answer(new LinkRefusedError(reason))
      }
      remember(hostname, addresses)
      answer(null, addresses)
    })
  }

  const timer = setInterval(() => {
    // Nobody waits any more: the lookup under way is enough.
    if (signal?.aborted) return clearInterval(timer)
    answerWithKnown("slow")
    if (!isAnswered && started < MAX_LOOKUPS) ask()
  }, SLOW_LOOKUP_MS)
  ask()
}
