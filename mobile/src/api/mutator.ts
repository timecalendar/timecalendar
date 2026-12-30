import { isBackendRuntimeReady } from "@/config/backend-runtime"
import { isRemovingData } from "@/config/data-removal"

import { CLIENT_HEADER, readClientHeader } from "./client-header"
import { getApiBaseUrl } from "./config"

export class ApiError<TBody = unknown> extends Error {
  constructor(
    readonly status: number,
    readonly body: TBody,
    /** The header `Retry-After`, in seconds. */
    readonly retryAfter: number | null = null,
    /** The header `ETag`, when present (e.g. on 304 Not Modified). */
    readonly etag: string | null = null,
    /** True when the response carried `X-Sync-Revalidating: 1`. */
    readonly revalidating: boolean = false,
  ) {
    super(`API request failed with status ${status}`)
    this.name = "ApiError"
  }
}

const responseEtags = new WeakMap<object, string>()
const responseRevalidating = new WeakMap<object, boolean>()

const readEtag = (headers: Headers | undefined): string | null => {
  const value = headers?.get?.("etag")?.trim()
  return value || null
}

const readRevalidating = (headers: Headers | undefined): boolean =>
  headers?.get?.("x-sync-revalidating")?.trim() === "1"

/** Returns the `ETag` header carried by the HTTP response that produced `data`. */
export const readResponseEtag = (data: unknown): string | undefined =>
  typeof data === "object" && data !== null
    ? responseEtags.get(data)
    : undefined

/** Returns true when the HTTP response that produced `data` carried `X-Sync-Revalidating: 1`. */
export const readResponseRevalidating = (data: unknown): boolean =>
  typeof data === "object" && data !== null
    ? responseRevalidating.get(data) === true
    : false

// Orval uses this to type the `error` of every generated hook.
export type ErrorType<TBody> = ApiError<TBody>

export interface ApiResponse<T> {
  status: number
  headers: Headers
  data: T | undefined
}

export type ApiTransportFailure = "malformed_body" | "oversized_body"

export class ApiTransportError extends Error {
  constructor(readonly failure: ApiTransportFailure) {
    super("API response could not be decoded")
    this.name = "ApiTransportError"
  }
}

// Hard upper bound on any single request. React Native's `fetch` has no timeout,
// so a black-hole network (captive portal, stalled TLS, a radio dropping
// mid-request) would leave the query `pending` forever with no `isError` and no
// recovery. The timeout aborts the request so the failure surfaces as an ordinary
// (recoverable) network error instead of an unresolvable hang.
const DEFAULT_TIMEOUT_MS = 15000
const CONTACT_PATH = "/contact"
const EXPORT_GUIDES_PATH = "/v1/export-guides"
const EXPORT_GUIDES_MAX_BODY_BYTES = 512 * 1024
const CLOSED_ACCOUNTS_PATH = "/v1/closed-accounts/"
const inFlightControllers = new Set<AbortController>()

export function cancelInFlightApiRequests(): void {
  for (const controller of inFlightControllers) controller.abort()
  inFlightControllers.clear()
}

const utf8ByteLength = (value: string): number => {
  let bytes = 0
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0
    if (codePoint <= 0x7f) bytes += 1
    else if (codePoint <= 0x7ff) bytes += 2
    else if (codePoint <= 0xffff) bytes += 3
    else bytes += 4
  }
  return bytes
}

// A number of seconds, or a date.
const readRetryAfter = (headers: Headers | undefined): number | null => {
  const value = headers?.get?.("retry-after")?.trim()
  if (!value) return null
  if (/^\d+$/.test(value)) return Number(value)
  // Date.parse would also read "-5" as a date.
  const at = value.endsWith("GMT") ? Date.parse(value) : NaN
  return Number.isNaN(at)
    ? null
    : Math.max(0, Math.ceil((at - Date.now()) / 1000))
}

const isSuccess = (status: number): boolean => status >= 200 && status < 300

// Every 2xx the API documents is JSON. HTML or other text on a 2xx is a Wi-Fi
// captive portal or a proxy page answering in the API's place: returning it as
// `data` would hand a string to code that writes arrays (the calendar sync).
const isHtml = (response: Response): boolean =>
  /\btext\/html\b/i.test(response.headers?.get?.("content-type") ?? "")

const parseBody = async (
  response: Response,
  sensitiveExportGuide: boolean,
): Promise<unknown> => {
  const text = await response.text()
  if (isSuccess(response.status) && isHtml(response)) {
    throw new ApiTransportError("malformed_body")
  }
  if (!text) return undefined
  if (
    sensitiveExportGuide &&
    utf8ByteLength(text) > EXPORT_GUIDES_MAX_BODY_BYTES
  ) {
    throw new ApiTransportError("oversized_body")
  }
  try {
    return JSON.parse(text)
  } catch {
    if (sensitiveExportGuide || isSuccess(response.status)) {
      throw new ApiTransportError("malformed_body")
    }
    // An error status may carry a plain-text body (a gateway's 502 page).
    return text
  }
}

// The routes of accounts and sync carry what a student typed, and access tokens.
// Development logs name their route only, without the id in the address.
const getAccountRoute = (pathname: string): string | undefined => {
  if (pathname.startsWith(CLOSED_ACCOUNTS_PATH)) {
    return `${CLOSED_ACCOUNTS_PATH}{id}`
  }
  return ["/v1/account", "/v1/sync"].some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  )
    ? pathname
    : undefined
}

type InternalApiResponse = ApiResponse<unknown>

const durationBucket = (milliseconds: number): string => {
  if (milliseconds < 250) return "lt_250ms"
  if (milliseconds < 1000) return "lt_1s"
  if (milliseconds < 5000) return "lt_5s"
  return "gte_5s"
}

const request = async (
  url: string,
  options: RequestInit,
): Promise<InternalApiResponse> => {
  if (!isBackendRuntimeReady()) {
    throw new Error("Backend runtime is resetting")
  }
  if (isRemovingData()) throw new Error("The data of the phone is going away")
  const fullUrl = `${getApiBaseUrl()}${url}`
  const method = options.method ?? "GET"
  const pathname = new URL(fullUrl).pathname
  const sensitiveMigrationReport = pathname === "/v1/migration-reports"
  const sensitiveTokenPath =
    pathname === "/v1/calendars/delete" ||
    pathname === "/notification-subscription" ||
    pathname === "/notification-subscription/unsubscribe"
  const accountRoute = getAccountRoute(pathname)
  const loggedPath = accountRoute ?? pathname
  const redactPayload =
    __DEV__ &&
    (accountRoute !== undefined ||
      pathname === CONTACT_PATH ||
      sensitiveMigrationReport ||
      sensitiveTokenPath)
  const sensitiveExportGuide = pathname === EXPORT_GUIDES_PATH
  const startedAt = Date.now()
  let responseStatus: number | undefined

  if (__DEV__ && !sensitiveExportGuide) {
    if (redactPayload) console.log(`[api] → ${method} ${loggedPath}`)
    else console.log(`[api] → ${method} ${fullUrl}`, options.body ?? "")
  }

  // Compose the caller's cancellation (TanStack Query aborts via `options.signal`
  // on unmount) with the timeout controller so EITHER source aborts the request.
  const controller = new AbortController()
  inFlightControllers.add(controller)
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
  const callerSignal = options.signal
  const onCallerAbort = () => controller.abort()
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort()
    else callerSignal.addEventListener("abort", onCallerAbort, { once: true })
  }

  try {
    const response = await fetch(fullUrl, {
      ...options,
      // Overrides the spread `options.signal`, which RN's `fetch` otherwise
      // ignored — the composed controller carries both timeout + caller aborts.
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
        [CLIENT_HEADER]: readClientHeader(),
      },
    })
    responseStatus = response.status

    const body = await parseBody(response, sensitiveExportGuide)
    const etag = readEtag(response.headers)
    const revalidating = readRevalidating(response.headers)
    if (
      isSuccess(response.status) &&
      typeof body === "object" &&
      body !== null
    ) {
      if (etag) responseEtags.set(body, etag)
      if (revalidating) responseRevalidating.set(body, true)
    }

    if (__DEV__) {
      if (sensitiveExportGuide) {
        console.log(
          `[api] ← ${method} ${EXPORT_GUIDES_PATH} status=${response.status} duration=${durationBucket(Date.now() - startedAt)} outcome=response`,
        )
      } else if (redactPayload)
        console.log(`[api] ← ${response.status} ${method} ${loggedPath}`)
      else
        console.log(
          `[api] ← ${response.status} ${method} ${fullUrl}`,
          body ?? "",
        )
    }

    return {
      status: response.status,
      headers: response.headers,
      data: body,
    }
  } catch (error) {
    if (__DEV__ && sensitiveExportGuide) {
      const outcome =
        error instanceof ApiTransportError ? error.failure : "transport_error"
      const status =
        responseStatus === undefined ? "" : ` status=${responseStatus}`
      console.log(
        `[api] ← ${method} ${EXPORT_GUIDES_PATH}${status} duration=${durationBucket(Date.now() - startedAt)} outcome=${outcome}`,
      )
    }
    throw error
  } finally {
    inFlightControllers.delete(controller)
    clearTimeout(timeout)
    callerSignal?.removeEventListener("abort", onCallerAbort)
  }
}

export function customFetchResponse<
  T extends { status: number; headers: Headers; data: unknown },
>(url: string, options: RequestInit): Promise<T>
export function customFetchResponse<T>(
  url: string,
  options: RequestInit,
): Promise<ApiResponse<T>>
export async function customFetchResponse<T>(
  url: string,
  options: RequestInit,
): Promise<ApiResponse<T>> {
  return (await request(url, options)) as ApiResponse<T>
}

export const customFetch = async <T>(
  url: string,
  options: RequestInit,
): Promise<T> => {
  const response = await request(url, options)
  if (!isSuccess(response.status)) {
    throw new ApiError(
      response.status,
      response.data,
      readRetryAfter(response.headers),
      readEtag(response.headers),
      readRevalidating(response.headers),
    )
  }
  return response.data as T
}
