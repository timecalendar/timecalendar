import axios, {
  AxiosError,
  AxiosHeaders,
  AxiosRequestConfig,
  AxiosResponse,
} from "axios"
import { Fetcher } from "modules/fetch/fetchers/fetcher"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { parseIcal } from "modules/fetch/parsers/parse-ical"
import {
  ICAL_ATTEMPT_TIMEOUT_MS,
  ICAL_FETCH_BUDGET_MS,
  ICAL_RETRY_ATTEMPTS,
  IMPORT_RETRY_DELAY_MS,
} from "modules/calendar-sync/calendar-sync.constants"
import {
  FetchContext,
  HttpValidators,
} from "modules/fetch/models/fetch-context"
import {
  CalendarFetchClassification,
  CalendarFetchFailure,
  CalendarFetchOutcome,
  CalendarFetchFinalDisposition,
  classifyCalendarFailure,
  dispositionOf,
  finalDispositionOf,
  NoCalendarEventsError,
  retryAfterDelayMs,
} from "modules/fetch/models/calendar-fetch-failure"
import { publicHttpAdapter } from "modules/shared/http/public-http-adapter"

const waitForRetry = (delayMs: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    // `reason` is typed `any`; abort() without a reason sets an AbortError.
    if (signal.aborted) return reject(signal.reason as Error)
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason as Error)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, delayMs)
    signal.addEventListener("abort", onAbort, { once: true })
  })

export type EgressRelay = {
  host: string
  path: string
  origin: string
  clientId: string
  clientSecret: string
}

type IcalFetcherOptions = {
  withRetries?: boolean
  /** The longest wait for one answer. */
  attemptTimeoutMs?: number
  /** The zone of the times that the file writes without one. UTC by default. */
  timeZone?: string
  relay?: EgressRelay
}

const parseUrl = (value: string) => {
  try {
    return new URL(value)
  } catch {
    return undefined
  }
}

// Checked on the raw value: URL parsing would accept user info, a query or a
// fragment and normalize paths like "/." to "/", and the relay must only get
// the token when its origin is exactly what was configured.
const RELAY_ORIGIN = /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i

const relayOrigin = (relay?: EgressRelay) => {
  if (!relay?.clientId || !relay.clientSecret) return undefined
  return RELAY_ORIGIN.test(relay.origin) ? parseUrl(relay.origin) : undefined
}

// The relay sits behind Cloudflare Access, which answers a missing or wrong
// service token with a redirect to its login page; following it would turn an
// auth failure into an "invalid ical" HTML page, so redirects stay off.
//
// A student chooses only the query: host and path must equal the configured
// ones, and the origin comes from the operator. The relay has no exemption from
// publicHttpAdapter, so its origin must have a public address.
const relayRequest = (
  url: string,
  relay: EgressRelay,
  origin: URL,
): Partial<AxiosRequestConfig> | undefined => {
  const target = parseUrl(url)
  if (target?.host !== relay.host || target.pathname !== relay.path)
    return undefined
  const relayed = new URL(origin)
  relayed.pathname = target.pathname
  relayed.search = target.search
  return {
    url: relayed.toString(),
    maxRedirects: 0,
    headers: {
      "CF-Access-Client-Id": relay.clientId,
      "CF-Access-Client-Secret": relay.clientSecret,
    },
  }
}

const isAccessLoginRedirect = (response?: AxiosResponse) =>
  !!response &&
  response.status >= 300 &&
  response.status < 400 &&
  /\/cdn-cgi\/access\/login/.test(String(response.headers?.location ?? ""))

const pickHeaders = (headers: AxiosResponse["headers"], names: string[]) =>
  Object.fromEntries(
    names.flatMap((name) =>
      headers?.[name] === undefined ? [] : [[name, headers[name]]],
    ),
  )

// Rebuilds a relayed request's failure without its request config and with
// only the response headers classification reads, so neither the service
// token nor an Access session cookie can reach logs or serialized errors.
const redactRelayFailure = (error: unknown): unknown => {
  if (!(error instanceof AxiosError)) return error
  const response = error.response && {
    status: error.response.status,
    statusText: error.response.statusText,
    headers: pickHeaders(error.response.headers, ["location", "retry-after"]),
    data: error.response.data as unknown,
    config: { headers: new AxiosHeaders() },
  }
  const redacted = new AxiosError(
    error.message,
    error.code,
    undefined,
    undefined,
    response as AxiosResponse | undefined,
  )
  if (isAccessLoginRedirect(redacted.response))
    return new CalendarFetchFailure("authentication", redacted)
  return redacted
}

const identityTransform = [(data: unknown) => data]

const isCalendarOrEmpty = (text: string) =>
  !text.trim() || /BEGIN:VCALENDAR/i.test(text.slice(0, 4_096))

const MAX_VALIDATOR_LENGTH = 512

const readValidatorHeader = (
  headers: AxiosResponse["headers"] | undefined,
  name: string,
): string | undefined => {
  const raw: unknown = headers?.[name]
  if (typeof raw !== "string") return undefined
  const value = raw.trim()
  if (
    value.length === 0 ||
    value.length > MAX_VALIDATOR_LENGTH ||
    /[\r\n]/.test(value)
  )
    return undefined
  return value
}

const extractValidators = (
  headers: AxiosResponse["headers"] | undefined,
): HttpValidators | undefined => {
  const etag = readValidatorHeader(headers, "etag")
  const lastModified = readValidatorHeader(headers, "last-modified")
  if (!etag && !lastModified) return undefined
  return {
    ...(etag ? { etag } : {}),
    ...(lastModified ? { lastModified } : {}),
  }
}

const normalizeUrlForCompare = (value: unknown): string | undefined =>
  typeof value === "string" ? parseUrl(value)?.href : undefined

const stripConditionalHeaders = (
  headers: Record<string, unknown> | undefined,
): void => {
  if (!headers) return
  for (const key of Object.keys(headers)) {
    const lower = key.toLowerCase()
    if (lower === "if-none-match" || lower === "if-modified-since") {
      delete headers[key]
    }
  }
}

const wasRedirectedToDifferentUrl = (
  rep: AxiosResponse,
  normalizedRequestedUrl: string | undefined,
  redirectedFlag: boolean,
): boolean => {
  const request = rep.request as
    | {
        res?: { responseUrl?: unknown }
        _redirectable?: { _redirectCount?: number }
      }
    | undefined
  const responseUrl = normalizeUrlForCompare(request?.res?.responseUrl)
  if (
    responseUrl &&
    normalizedRequestedUrl &&
    responseUrl !== normalizedRequestedUrl
  ) {
    return true
  }
  const redirectCount = request?._redirectable?._redirectCount ?? 0
  if (
    (redirectedFlag || redirectCount > 0) &&
    (!responseUrl || responseUrl !== normalizedRequestedUrl)
  ) {
    return true
  }
  return false
}

/**
 * Thrown by `IcalFetcher.fetch` only when the caller passed conditional HTTP
 * validators (`If-None-Match` / `If-Modified-Since`) and the upstream replied
 * with `304 Not Modified`.
 */
export class CalendarNotModifiedError extends Error {
  constructor(public readonly validators?: HttpValidators) {
    super("Calendar not modified")
    this.name = "CalendarNotModifiedError"
  }
}

const defaultOptions: IcalFetcherOptions = {
  withRetries: false,
}

export class IcalFetcher implements Fetcher {
  constructor(private readonly options: IcalFetcherOptions = defaultOptions) {}

  async fetch(
    url: string,
    context: FetchContext = {},
  ): Promise<FetcherCalendarEvent[]> {
    // Some badly configured ADE instances do not return the ICal file
    // every time. Therefore, the request must be repeated several times
    // until the ICal file is obtained.
    const { importEffort } = context
    const attempts = importEffort
      ? // A corrected link is asked at least once.
        Math.max(1, importEffort.attemptsLeft)
      : this.options.withRetries
        ? ICAL_RETRY_ATTEMPTS
        : 1
    const budgetEndsAt =
      importEffort?.endsAt ?? Date.now() + ICAL_FETCH_BUDGET_MS
    const budgetController = new AbortController()
    const abortFromParent = () => budgetController.abort(context.signal?.reason)
    context.signal?.addEventListener("abort", abortFromParent, { once: true })
    const budgetTimer = setTimeout(
      () =>
        budgetController.abort(
          Object.assign(new Error("iCalendar fetch budget exceeded"), {
            code: "ETIMEDOUT",
          }),
        ),
      Math.max(0, budgetEndsAt - Date.now()),
    )

    const axiosConfig: AxiosRequestConfig = {
      method: "get",
      url,
      adapter: publicHttpAdapter,
      signal: budgetController.signal,
      responseType: "text",
      transformResponse: identityTransform,
    }

    const origin = relayOrigin(this.options.relay)
    const relayed =
      origin && this.options.relay
        ? relayRequest(url, this.options.relay, origin)
        : undefined
    if (relayed) Object.assign(axiosConfig, relayed)

    const requestValidators = context.conditional?.validators
    const conditionalHeaders: Record<string, string> = {}
    if (requestValidators?.etag)
      conditionalHeaders["If-None-Match"] = requestValidators.etag
    if (requestValidators?.lastModified)
      conditionalHeaders["If-Modified-Since"] = requestValidators.lastModified
    const hasConditionalHeaders = Object.keys(conditionalHeaders).length > 0
    if (hasConditionalHeaders) {
      axiosConfig.headers = {
        ...(axiosConfig.headers as Record<string, string> | undefined),
        ...conditionalHeaders,
      }
      axiosConfig.validateStatus = (status) =>
        (status >= 200 && status < 300) || status === 304
    }

    const requestedUrl = axiosConfig.url ?? url
    const normalizedRequestedUrl = normalizeUrlForCompare(requestedUrl)

    let outcome: CalendarFetchOutcome = "cancelled"
    let finalDisposition: CalendarFetchFinalDisposition = "cancelled"
    let lastFailure: CalendarFetchFailure | undefined

    try {
      const initialClassification = classifyCalendarFailure({ url })
      if (initialClassification === "invalid_url") {
        throw new CalendarFetchFailure(
          initialClassification,
          new Error(initialClassification),
        )
      }

      for (let attempt = 0; attempt < attempts; attempt++) {
        if (context.signal?.aborted) {
          throw context.signal.reason
        }
        const remainingBudget = budgetEndsAt - Date.now()
        if (remainingBudget <= 0 || budgetController.signal.aborted) break
        context.onAttempt?.()
        if (importEffort) importEffort.attemptsLeft--

        try {
          let redirectedToDifferentUrl = false
          const buildAttemptConfig = (
            includeConditional: boolean,
          ): AxiosRequestConfig => {
            const { validateStatus, ...baseConfig } = axiosConfig
            const headers = axiosConfig.headers
              ? { ...(axiosConfig.headers as Record<string, string>) }
              : undefined
            if (!includeConditional) stripConditionalHeaders(headers)
            return {
              ...baseConfig,
              ...(headers ? { headers } : {}),
              ...(includeConditional && validateStatus
                ? { validateStatus }
                : {}),
              timeout: Math.min(
                this.options.attemptTimeoutMs ?? ICAL_ATTEMPT_TIMEOUT_MS,
                Math.max(1, budgetEndsAt - Date.now()),
              ),
              beforeRedirect: (options: Record<string, unknown>) => {
                const targetUrl = normalizeUrlForCompare(options.href)
                if (!targetUrl || targetUrl !== normalizedRequestedUrl) {
                  redirectedToDifferentUrl = true
                  stripConditionalHeaders(
                    options.headers as Record<string, unknown> | undefined,
                  )
                }
              },
            }
          }

          let rep = await axios.request<string>(
            buildAttemptConfig(hasConditionalHeaders),
          )
          let redirected = wasRedirectedToDifferentUrl(
            rep,
            normalizedRequestedUrl,
            redirectedToDifferentUrl,
          )

          if (hasConditionalHeaders && rep.status === 304) {
            if (!redirected) {
              const responseValidators = extractValidators(rep.headers)
              if (responseValidators)
                context.conditional?.onResponseValidators?.(responseValidators)
              outcome = "success"
              finalDisposition = "success"
              throw new CalendarNotModifiedError(responseValidators)
            }
            // A 304 received after redirecting to a different resource cannot
            // be trusted against the original URL's validators; refetch
            // unconditionally without storing validators.
            rep = await axios.request<string>(buildAttemptConfig(false))
            redirected = true
          }

          let events: FetcherCalendarEvent[]
          try {
            events = parseIcal(rep.data, this.options.timeZone)
          } catch (error) {
            throw new CalendarFetchFailure(
              classifyCalendarFailure({
                error,
                parserResult:
                  // A web page has no class either, and it is no calendar.
                  error instanceof NoCalendarEventsError &&
                  isCalendarOrEmpty(rep.data)
                    ? "no_events"
                    : "invalid_ical",
                url,
              }),
              error,
            )
          }
          if (events.length === 0)
            throw new CalendarFetchFailure(
              "no_events",
              new Error("No events found"),
            )
          if (!redirected && context.conditional?.onResponseValidators) {
            const responseValidators = extractValidators(rep.headers)
            if (responseValidators)
              context.conditional.onResponseValidators(responseValidators)
          }
          outcome = "success"
          finalDisposition = "success"
          return events
        } catch (caught: unknown) {
          if (caught instanceof CalendarNotModifiedError) throw caught
          const error = relayed ? redactRelayFailure(caught) : caught
          if (context.signal?.aborted) {
            throw context.signal.reason
          }

          const classification: CalendarFetchClassification =
            error instanceof CalendarFetchFailure
              ? error.classification
              : budgetController.signal.aborted
                ? "timeout"
                : classifyCalendarFailure({ error, url })
          lastFailure =
            error instanceof CalendarFetchFailure
              ? error
              : new CalendarFetchFailure(classification, error)
          if (
            dispositionOf(classification) === "terminal" ||
            budgetController.signal.aborted ||
            attempt + 1 >= attempts
          )
            break

          const headers =
            error instanceof AxiosError ? error.response?.headers : undefined
          const delayMs = Math.max(
            classification === "rate_limited"
              ? retryAfterDelayMs(headers?.["retry-after"], Date.now())
              : 0,
            importEffort && classification !== "timeout"
              ? IMPORT_RETRY_DELAY_MS
              : 0,
          )
          if (delayMs >= budgetEndsAt - Date.now()) break
          if (delayMs > 0) await waitForRetry(delayMs, budgetController.signal)
        }
      }
      throw (
        lastFailure ??
        new CalendarFetchFailure(
          "timeout",
          new Error("iCalendar fetch budget exceeded"),
        )
      )
    } catch (error) {
      if (error instanceof CalendarNotModifiedError) throw error
      if (context.signal?.aborted) {
        outcome = "cancelled"
        finalDisposition = "cancelled"
        throw context.signal.reason
      }
      const classification =
        error instanceof CalendarFetchFailure
          ? error.classification
          : budgetController.signal.aborted
            ? "timeout"
            : classifyCalendarFailure({ error, url })
      outcome = classification
      finalDisposition = finalDispositionOf(classification)
      // The time can end during the wait between two requests.
      throw error instanceof CalendarFetchFailure
        ? error
        : new CalendarFetchFailure(classification, error)
    } finally {
      clearTimeout(budgetTimer)
      context.signal?.removeEventListener("abort", abortFromParent)
      context.onFinal?.(outcome, finalDisposition)
    }
  }
}
