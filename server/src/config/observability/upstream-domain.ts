import { createHash } from "node:crypto"
import { isIP } from "node:net"
import { KNOWN_ADE_HOSTS } from "modules/import-failure/known-ade-hosts"
import { cleanAddress } from "modules/sync/calendars/address-key"

export const REVIEWED_UPSTREAM_DOMAINS = [
  "ensea.fr",
  "esiee.fr",
  "grenet.fr",
  "u-bourgogne.fr",
  "u-pec.fr",
  "univ-amu.fr",
  "univ-angers.fr",
  "univ-eiffel.fr",
  "univ-lehavre.fr",
  "univ-lyon1.fr",
  "univ-orleans.fr",
  "univ-poitiers.fr",
  "univ-rennes1.fr",
  "univ-rouen.fr",
  "univ-st-etienne.fr",
] as const

export type ReviewedUpstreamDomain = (typeof REVIEWED_UPSTREAM_DOMAINS)[number]
export type UpstreamDomain = ReviewedUpstreamDomain | "custom" | "invalid"

const MAX_UPSTREAM_INPUT_LENGTH = 2048
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

const isPrivateIpv4 = (hostname: string) => {
  const octets = hostname.split(".").map(Number)
  if (octets.length !== 4) return false
  const [first, second] = octets
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  )
}

const embeddedIpv4 = (hostname: string): string | undefined => {
  const match = /^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(hostname)
  if (!match) return undefined
  const high = Number.parseInt(match[1], 16)
  const low = Number.parseInt(match[2], 16)
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`
}

const isUnsafeAddress = (hostname: string) => {
  if (hostname === "localhost" || hostname.endsWith(".localhost")) return true
  const ipVersion = isIP(hostname)
  if (ipVersion === 4) return isPrivateIpv4(hostname)
  if (ipVersion === 6) {
    const normalized = hostname.toLowerCase()
    const ipv4 = embeddedIpv4(normalized)
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) ||
      (ipv4 !== undefined && isPrivateIpv4(ipv4))
    )
  }
  return false
}

const parseHostname = (input: string): string | undefined => {
  const value = input.trim().replace(/^webcal:/i, "https:")
  if (!value || value.length > MAX_UPSTREAM_INPUT_LENGTH) return undefined

  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value)
  if (!hasScheme && /[/@?#]/.test(value)) return undefined

  try {
    const url = new URL(hasScheme ? value : `http://${value}`)
    if (!/^https?:$/.test(url.protocol) || url.username || url.password)
      return undefined
    const hostname = url.hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, "")
      .replace(/\.+$/, "")
    if (!hostname || hostname.length > 253 || isUnsafeAddress(hostname))
      return undefined
    if (
      isIP(hostname) === 0 &&
      !hostname.split(".").every((label) => HOST_LABEL.test(label))
    )
      return undefined
    return hostname
  } catch {
    return undefined
  }
}

export function classifyUpstreamDomain(input: string): UpstreamDomain {
  const hostname = parseHostname(input)
  if (!hostname) return "invalid"

  return (
    REVIEWED_UPSTREAM_DOMAINS.find(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    ) ?? "custom"
  )
}

/** How many hosts one process keeps apart. About 130 are known schools. */
const MAX_HOSTS = 300
/** So many different links must work before a new host has a name. */
const LINKS_OF_A_SCHOOL = 3
const MAX_CANDIDATES = 1_000

/** Schools that are not in KNOWN_ADE_HOSTS, and have many calendars. */
const OTHER_BUSY_HOSTS = [
  "adeapp.bordeaux-inp.fr",
  "apps-int.insa-strasbourg.fr",
  "edt-v2.univ-nantes.fr",
  "monemploidutemps.unistra.fr",
  "tempo.univ-rennes2.fr",
]

/** A link can hold a password, and the server keeps this one in memory. */
const digestOf = (link: string) =>
  createHash("sha256").update(cleanAddress(link)).digest("base64")

/**
 * The host of a calendar, as a label, to see a school that stops: many calendars
 * have no school, and a school can have several hosts. A student can paste any
 * address, also the one of a server at home. So a host that nobody knows is
 * `other`, until 3 different links of it gave a calendar (`isProven`), and while
 * there is room.
 */
export const boundHosts = () => {
  const hosts = new Set<string>([...KNOWN_ADE_HOSTS, ...OTHER_BUSY_HOSTS])
  const candidates = new Map<string, Set<string>>()

  return (input: string, isProven: boolean): string => {
    const hostname = parseHostname(input)
    if (!hostname || isIP(hostname)) return "other"
    if (hosts.has(hostname)) return hostname
    if (!isProven || hosts.size >= MAX_HOSTS) return "other"

    if (candidates.size >= MAX_CANDIDATES) candidates.clear()
    const links = candidates.get(hostname) ?? new Set()
    candidates.set(hostname, links.add(digestOf(input)))
    if (links.size < LINKS_OF_A_SCHOOL) return "other"
    candidates.delete(hostname)
    hosts.add(hostname)
    return hostname
  }
}
