import { MatcherFn } from "modules/fetch/strategies/school-strategy-options.type"

/** The name of the server a link opens, in small letters. */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return undefined
  }
}

/**
 * Matches the links that open this server or one below it. A text matches the
 * whole link: it also takes a link of another school that only mentions the
 * name, and that school then loses its rules.
 */
export const matchHost =
  (domain: string): MatcherFn =>
  ({ source }) => {
    const host = hostOf(source.url)
    return host === domain || !!host?.endsWith(`.${domain}`)
  }
