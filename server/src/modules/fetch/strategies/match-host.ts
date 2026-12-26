/** The name of the server a link opens, in small letters. */
export const hostOf = (url: string) => {
  try {
    // "example.fr." is the full spelling of "example.fr".
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "")
  } catch {
    return undefined
  }
}

const patterns = new Map<string, RegExp>()

const patternOf = (domain: string): RegExp => {
  const known = patterns.get(domain)
  if (known) return known
  const text = domain
    .replace(/[.]/g, "\\.")
    // Some schools open a server every year: "planning-*.example.fr".
    .replace(/\*/g, "[\\d-]+")
  const pattern = new RegExp(`(?:^|\\.)${text}$`)
  patterns.set(domain, pattern)
  return pattern
}

/**
 * If a host is this one or one below it. Never compare the whole link: it can
 * mention a school without opening its server. A star stands for the year.
 */
export const matchesHost = (
  host: string | undefined,
  domain: string,
): boolean => host !== undefined && patternOf(domain).test(host)
