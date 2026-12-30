import { brotliDecompressSync, gunzipSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import { compressHttpResponse, selectEncoding } from "./compressResponse.server"

const BIG_HTML = `<!doctype html><html><body>${"<p>TimeCalendar</p>".repeat(200)}</body></html>`

describe("selectEncoding", () => {
  it("prefers brotli over gzip on equal weights", () => {
    expect(selectEncoding("gzip, deflate, br")).toBe("br")
  })

  it("honors quality weights and q=0 opt-outs", () => {
    expect(selectEncoding("br;q=0, gzip;q=0.8")).toBe("gzip")
    expect(selectEncoding("gzip;q=1.0, br;q=0.5")).toBe("gzip")
    expect(selectEncoding("br;q=0, gzip;q=0")).toBeNull()
    expect(selectEncoding(null)).toBeNull()
  })
})

describe("compressHttpResponse", () => {
  it("streams brotli-compressed HTML and sets Vary: Accept-Encoding", async () => {
    const req = new Request("https://example.test/", {
      headers: { "accept-encoding": "gzip, br" },
    })
    const res = new Response(BIG_HTML, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=0, s-maxage=300",
      },
    })

    const compressed = compressHttpResponse(req, res)
    expect(compressed.headers.get("content-encoding")).toBe("br")
    expect(compressed.headers.get("vary")).toBe("Accept-Encoding")
    expect(compressed.headers.get("cache-control")).toBe(
      "public, max-age=0, s-maxage=300",
    )
    expect(compressed.headers.has("content-length")).toBe(false)

    const bytes = Buffer.from(await compressed.arrayBuffer())
    expect(bytes.length).toBeLessThan(BIG_HTML.length / 5)
    expect(brotliDecompressSync(bytes).toString("utf8")).toBe(BIG_HTML)
  })

  it("falls back to gzip when brotli is not accepted", async () => {
    const req = new Request("https://example.test/", {
      headers: { "accept-encoding": "gzip" },
    })
    const res = new Response(BIG_HTML, {
      status: 200,
      headers: { "content-type": "text/html" },
    })

    const compressed = compressHttpResponse(req, res)
    expect(compressed.headers.get("content-encoding")).toBe("gzip")
    const bytes = Buffer.from(await compressed.arrayBuffer())
    expect(gunzipSync(bytes).toString("utf8")).toBe(BIG_HTML)
  })

  it("skips HEAD requests, tiny known bodies, binary assets, and already-encoded responses", () => {
    const headReq = new Request("https://example.test/", {
      method: "HEAD",
      headers: { "accept-encoding": "br" },
    })
    const htmlRes = new Response(BIG_HTML, {
      headers: { "content-type": "text/html" },
    })
    expect(compressHttpResponse(headReq, htmlRes)).toBe(htmlRes)

    const getReq = new Request("https://example.test/", {
      headers: { "accept-encoding": "br" },
    })
    const smallRes = new Response("ok", {
      headers: { "content-type": "text/html", "content-length": "2" },
    })
    expect(compressHttpResponse(getReq, smallRes)).toBe(smallRes)

    const imgRes = new Response(BIG_HTML, {
      headers: { "content-type": "image/webp" },
    })
    expect(compressHttpResponse(getReq, imgRes)).toBe(imgRes)

    const encodedRes = new Response(BIG_HTML, {
      headers: { "content-type": "text/html", "content-encoding": "gzip" },
    })
    expect(compressHttpResponse(getReq, encodedRes)).toBe(encodedRes)
  })
})
