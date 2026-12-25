import { getAdeExportWindow } from "modules/fetch/renamers/ade-export-window"
import { UrlRenamer } from "modules/fetch/renamers/url-renamer"

const ADE_EXPORT_PATH =
  /\/jsp\/custom\/modules\/plannings\/(?:anonymous_cal|direct_cal)\.jsp$/

/**
 * ADE serves the same export servlet for its "iCal" and "vCal" download
 * options, and both honor `firstDate`/`lastDate`. Any other or missing
 * `calType` is left alone: its default is not documented.
 */
const ADE_CALENDAR_EXPORT_TYPES = new Set(["ical", "vcal"])

/**
 * Sets the dates in the query as text. `URLSearchParams` would write every
 * other value again: the ADE of Lorraine reads `resources=1,2` but answers
 * `resources=1%2C2` with an error.
 */
const withWindow = (
  query: string,
  { firstDate, lastDate }: { firstDate: string; lastDate: string },
) => {
  const missing = new Map([
    ["firstDate", firstDate],
    ["lastDate", lastDate],
  ])
  const parameters: string[] = []
  for (const parameter of query.split("&")) {
    // The "&" keeps a name that starts with "?", which the class would drop.
    const [name = ""] = new URLSearchParams(`&${parameter}`).keys()
    if (missing.has(name)) {
      parameters.push(`${name}=${missing.get(name)}`)
      missing.delete(name)
    } else if (!["firstDate", "lastDate", "nbWeeks"].includes(name)) {
      parameters.push(parameter)
    }
  }
  for (const [name, date] of missing) parameters.push(`${name}=${date}`)
  return parameters.join("&")
}

export class AdeExportWindowRenamer implements UrlRenamer {
  constructor(private readonly currentDate: () => Date = () => new Date()) {}

  rename(url: string) {
    let parsedUrl: URL
    try {
      parsedUrl = new URL(url)
    } catch {
      return url
    }

    if (
      !["http:", "https:"].includes(parsedUrl.protocol) ||
      !ADE_EXPORT_PATH.test(parsedUrl.pathname) ||
      !ADE_CALENDAR_EXPORT_TYPES.has(
        parsedUrl.searchParams.get("calType")?.toLowerCase() ?? "",
      )
    ) {
      return url
    }

    const hasExplicitPair =
      parsedUrl.searchParams.has("firstDate") &&
      parsedUrl.searchParams.has("lastDate")
    if (!hasExplicitPair && !parsedUrl.searchParams.has("nbWeeks")) {
      return url
    }

    const query = parsedUrl.search.slice(1)
    parsedUrl.search = `?${withWindow(query, getAdeExportWindow(this.currentDate()))}`
    return parsedUrl.toString()
  }
}

const adeExportWindowRenamer = new AdeExportWindowRenamer()

export default adeExportWindowRenamer
