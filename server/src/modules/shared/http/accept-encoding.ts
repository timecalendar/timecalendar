import { promisify } from "node:util"
import { brotliCompress, constants as zlibConstants, gzip } from "node:zlib"
import { toExactBuffer } from "./gzip-concat"

export type ContentEncoding = "br" | "gzip" | "identity"

const gzipPromise = promisify(gzip)
const brotliCompressPromise = promisify(brotliCompress)

const parseQuality = (tokens: string[]): number => {
  let q = 1
  for (let j = 1; j < tokens.length; j++) {
    const param = tokens[j].trim().toLowerCase()
    const eq = param.indexOf("=")
    if (eq === -1) continue
    if (param.slice(0, eq).trim() !== "q") continue
    const parsed = Number.parseFloat(param.slice(eq + 1).trim())
    if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
      q = Math.min(1, Math.max(0, parsed))
    }
  }
  return q
}

const parseAcceptedQualities = (
  header: string | string[] | undefined,
): { br: number; gzip: number } => {
  if (!header) return { br: 0, gzip: 0 }
  const raw = Array.isArray(header) ? header.join(",") : header
  if (raw.length === 0) return { br: 0, gzip: 0 }

  let br: number | undefined
  let gzipQ: number | undefined

  const parts = raw.split(",")
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim()
    if (part.length === 0) continue
    const tokens = part.split(";")
    const coding = tokens[0].trim().toLowerCase()
    if (coding !== "br" && coding !== "gzip") continue

    const q = parseQuality(tokens)
    if (coding === "br" && br === undefined) {
      br = q
    } else if (coding === "gzip" && gzipQ === undefined) {
      gzipQ = q
    }
  }

  return {
    br: br !== undefined && br > 0 ? br : 0,
    gzip: gzipQ !== undefined && gzipQ > 0 ? gzipQ : 0,
  }
}

/**
 * Negotiates `br`, `gzip`, or `identity` from an RFC 9110 `Accept-Encoding`
 * header, respecting `q` weights and preferring `br` over `gzip` on ties.
 */
export const pickEncoding = (
  header: string | string[] | undefined,
): ContentEncoding => {
  const { br, gzip: gzipQ } = parseAcceptedQualities(header)
  if (br > 0 && br >= gzipQ) return "br"
  if (gzipQ > 0) return "gzip"
  return "identity"
}

/**
 * Checks whether an `Accept-Encoding` header allows `gzip` (respecting `q=0`).
 */
export const acceptsGzip = (header: string | string[] | undefined): boolean =>
  parseAcceptedQualities(header).gzip > 0

/** Non-blocking fast gzip compression on the libuv worker pool (level 1). */
export const gzipFastAsync = async (input: Buffer): Promise<Buffer> =>
  toExactBuffer(await gzipPromise(input, { level: 1 }))

/**
 * Non-blocking fast Brotli compression on the libuv worker pool (quality 4,
 * text mode, tuned for JSON responses).
 */
export const brotliFastAsync = async (input: Buffer): Promise<Buffer> =>
  toExactBuffer(
    await brotliCompressPromise(input, {
      params: {
        [zlibConstants.BROTLI_PARAM_QUALITY]: 4,
        [zlibConstants.BROTLI_PARAM_MODE]: zlibConstants.BROTLI_MODE_TEXT,
        [zlibConstants.BROTLI_PARAM_SIZE_HINT]: input.byteLength,
      },
    }),
  )
