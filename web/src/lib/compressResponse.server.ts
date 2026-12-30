import { Readable } from "node:stream"
import type { ReadableStream as NodeReadableStream } from "node:stream/web"
import { constants, createBrotliCompress, createGzip } from "node:zlib"

const MIN_COMPRESS_BYTES = 1024

const COMPRESSIBLE_TYPES = [
  "text/html",
  "text/plain",
  "text/xml",
  "application/json",
  "application/xml",
  "application/javascript",
  "image/svg+xml",
]

type Encoding = "br" | "gzip"

const isCompressibleType = (contentType: string | null): boolean => {
  if (!contentType) return false
  const mime = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? ""
  return COMPRESSIBLE_TYPES.includes(mime)
}

/** Picks the best supported encoding from `Accept-Encoding`, honoring `q` weights. */
export function selectEncoding(acceptEncoding: string | null): Encoding | null {
  if (!acceptEncoding) return null
  let br = 0
  let gzip = 0
  for (const raw of acceptEncoding.split(",")) {
    const [token, ...params] = raw.split(";")
    const name = token?.trim().toLowerCase()
    if (name !== "br" && name !== "gzip") continue
    const qParam = params
      .map((param) => param.trim().split("="))
      .find(([key]) => key?.toLowerCase() === "q")?.[1]
    const weight = qParam === undefined ? 1 : Number.parseFloat(qParam)
    if (!Number.isFinite(weight) || weight <= 0) continue
    if (name === "br") br = Math.max(br, weight)
    else gzip = Math.max(gzip, weight)
  }
  if (br === 0 && gzip === 0) return null
  return br >= gzip ? "br" : "gzip"
}

const withVaryAcceptEncoding = (headers: Headers) => {
  const existing = headers.get("vary")
  if (!existing) {
    headers.set("vary", "Accept-Encoding")
    return
  }
  const tokens = existing.split(",").map((entry) => entry.trim().toLowerCase())
  if (!tokens.includes("*") && !tokens.includes("accept-encoding")) {
    headers.set("vary", `${existing}, Accept-Encoding`)
  }
}

/**
 * Compresses dynamic SSR HTML and JSON responses on the fly while preserving
 * streaming. Leaves already-compressed, non-200, tiny, or binary responses intact.
 */
export function compressHttpResponse(
  request: Request,
  response: Response,
): Response {
  if (request.method !== "GET" && request.method !== "POST") return response
  if (response.status !== 200 || !response.body) return response
  if (response.headers.has("content-encoding")) return response
  if (!isCompressibleType(response.headers.get("content-type"))) return response

  const lengthHeader = response.headers.get("content-length")
  if (lengthHeader !== null) {
    const length = Number.parseInt(lengthHeader, 10)
    if (Number.isFinite(length) && length < MIN_COMPRESS_BYTES) return response
  }

  const encoding = selectEncoding(request.headers.get("accept-encoding"))
  if (!encoding) {
    const headers = new Headers(response.headers)
    withVaryAcceptEncoding(headers)
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }

  const compressor =
    encoding === "br"
      ? createBrotliCompress({
          flush: constants.BROTLI_OPERATION_FLUSH,
          params: {
            [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
            [constants.BROTLI_PARAM_QUALITY]: 4,
          },
        })
      : createGzip({ level: 6, flush: constants.Z_SYNC_FLUSH })

  const headers = new Headers(response.headers)
  headers.delete("content-length")
  headers.set("content-encoding", encoding)
  withVaryAcceptEncoding(headers)

  const nodeStream = Readable.fromWeb(
    response.body as unknown as NodeReadableStream,
  )
  nodeStream.on("error", () => {
    if (!compressor.destroyed) compressor.destroy()
  })
  compressor.on("error", () => {
    if (!nodeStream.destroyed) nodeStream.destroy()
  })
  compressor.on("close", () => {
    if (!nodeStream.destroyed) nodeStream.destroy()
  })
  const compressed = Readable.toWeb(
    nodeStream.pipe(compressor),
  ) as unknown as ReadableStream<Uint8Array>

  return new Response(compressed, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
