import { promisify } from "node:util"
import { gzip } from "node:zlib"

const gzipPromise = promisify(gzip)

/**
 * Checks whether an `Accept-Encoding` header allows `gzip` (respecting `q=0`).
 */
export const acceptsGzip = (header: string | string[] | undefined): boolean => {
  if (!header) return false
  const raw = Array.isArray(header) ? header.join(",") : header
  if (!raw.toLowerCase().includes("gzip")) return false

  const parts = raw.split(",")
  for (let i = 0; i < parts.length; i++) {
    const tokens = parts[i].trim().split(";")
    const coding = tokens[0]?.trim().toLowerCase()
    if (coding !== "gzip") continue
    let q = 1
    for (let j = 1; j < tokens.length; j++) {
      const param = tokens[j].trim().toLowerCase()
      if (param.startsWith("q=")) {
        const parsed = Number.parseFloat(param.slice(2))
        if (!Number.isNaN(parsed)) q = parsed
      }
    }
    return q > 0
  }
  return false
}

/** Non-blocking fast gzip compression on the libuv worker pool (level 1). */
export const gzipFastAsync = (input: Buffer): Promise<Buffer> =>
  gzipPromise(input, { level: 1 })
