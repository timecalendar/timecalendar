import meter from "config/observability/meter"

/** Why a link was refused. Used as a metric label: keep this list fixed. */
export type LinkRefusalReason =
  | "loopback"
  | "private"
  | "carrier_nat"
  | "link_local"
  | "multicast"
  | "reserved"
  | "unsupported_scheme"
  | "too_many_redirects"
  | "too_large"
  | "login_code"

const refusals = meter.createCounter("calendar_link_refused_total", {
  description: "Calendar links the server refused to open, by reason",
  unit: "{links}",
})

export const recordLinkRefusal = (reason: LinkRefusalReason) =>
  refusals.add(1, { reason })

/**
 * The one message a caller can read for a refused address and for a name that
 * does not resolve. Two messages would tell which names exist in our network.
 */
export const ADDRESS_NOT_REACHABLE = "The address cannot be reached"

export class LinkRefusedError extends Error {
  constructor(readonly reason: LinkRefusalReason) {
    super(ADDRESS_NOT_REACHABLE)
    this.name = "LinkRefusedError"
  }
}
