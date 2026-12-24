// Counts what browsers blocked. A report names the page and the blocked
// address, and either can hold a calendar token: the only thing kept from it is
// the name of the directive, and only when it is one of these.
const DIRECTIVES = [
  "default-src",
  "script-src",
  "script-src-elem",
  "script-src-attr",
  "style-src",
  "style-src-elem",
  "style-src-attr",
  "img-src",
  "font-src",
  "connect-src",
  "media-src",
  "frame-src",
  "worker-src",
  "manifest-src",
  "object-src",
  "base-uri",
  "frame-ancestors",
  "form-action",
] as const

type CountedDirective = (typeof DIRECTIVES)[number] | "other"

const MAX_REPORT_BYTES = 16 * 1024
/** At most one log line per period, however many reports arrive. */
const SUMMARY_PERIOD_MS = 10 * 60 * 1000

const counts = new Map<CountedDirective, number>()
let summaryTimer: NodeJS.Timeout | undefined

/** Writes the counts to the log, then starts again from zero. */
export const logReportSummary = () => {
  clearTimeout(summaryTimer)
  summaryTimer = undefined
  if (counts.size === 0) return
  console.info(
    JSON.stringify({
      message: "content policy violations",
      counts: Object.fromEntries(counts),
    }),
  )
  counts.clear()
}
// A deployment replaces the server: keep what this one counted.
process.once("exit", logReportSummary)

const readLimitedText = async (request: Request) => {
  const decoder = new TextDecoder()
  let text = ""
  let size = 0
  // Leaving the loop early cancels the rest of the body.
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength
    if (size > MAX_REPORT_BYTES) return ""
    text += decoder.decode(chunk, { stream: true })
  }
  return text
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

const blockedDirective = (body: string): CountedDirective | null => {
  const parsed: unknown = JSON.parse(body)
  const report = isRecord(parsed) ? parsed["csp-report"] : undefined
  if (!isRecord(report)) return null
  // Older browsers send only the second one.
  const name = report["effective-directive"] ?? report["violated-directive"]
  return DIRECTIVES.find((directive) => directive === name) ?? "other"
}

/** Answers 204 whatever arrives: a browser does nothing with the answer. */
export const countReport = async (request: Request) => {
  const directive = await readLimitedText(request)
    .then(blockedDirective)
    .catch(() => null)
  if (directive) {
    counts.set(directive, (counts.get(directive) ?? 0) + 1)
    summaryTimer ??= setTimeout(logReportSummary, SUMMARY_PERIOD_MS).unref()
  }
  return new Response(null, { status: 204 })
}
