import {
  brotliDecompressSync,
  constants,
  createBrotliDecompress,
  createGunzip,
  gunzipSync,
} from "node:zlib"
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

  it("sets and appends Vary: Accept-Encoding on eligible identity responses", async () => {
    const noAcceptReq = new Request("https://example.test/")
    const htmlRes = new Response(BIG_HTML, {
      headers: { "content-type": "text/html; charset=utf-8" },
    })
    const identity = compressHttpResponse(noAcceptReq, htmlRes)
    expect(identity.headers.has("content-encoding")).toBe(false)
    expect(identity.headers.get("vary")).toBe("Accept-Encoding")
    expect(await identity.text()).toBe(BIG_HTML)

    const optOutReq = new Request("https://example.test/", {
      headers: { "accept-encoding": "br;q=0, gzip;q=0" },
    })
    const withExistingVary = new Response(BIG_HTML, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        vary: "Cookie",
      },
    })
    const appended = compressHttpResponse(optOutReq, withExistingVary)
    expect(appended.headers.has("content-encoding")).toBe(false)
    expect(appended.headers.get("vary")).toBe("Cookie, Accept-Encoding")

    const brReq = new Request("https://example.test/", {
      headers: { "accept-encoding": "br" },
    })
    const compressedWithVary = compressHttpResponse(
      brReq,
      new Response(BIG_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          vary: "Cookie",
        },
      }),
    )
    expect(compressedWithVary.headers.get("content-encoding")).toBe("br")
    expect(compressedWithVary.headers.get("vary")).toBe(
      "Cookie, Accept-Encoding",
    )
  })
})

describe("compressHttpResponse streaming", () => {
  it.each(["gzip", "br"] as const)(
    "flushes streamed %s HTML chunks before stream close",
    async (encoding) => {
      const encoder = new TextEncoder()
      const shell =
        "<!doctype html><html><head><title>TimeCalendar</title></head><body><div id='shell'>Loading</div>"
      const tail = "<main>Ready</main></body></html>"

      let controller!: ReadableStreamDefaultController<Uint8Array>
      const source = new ReadableStream<Uint8Array>({
        start(ctrl) {
          controller = ctrl
        },
      })

      const req = new Request("https://example.test/app", {
        headers: { "accept-encoding": encoding },
      })
      const res = new Response(source, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      })

      const compressed = compressHttpResponse(req, res)
      expect(compressed.headers.get("content-encoding")).toBe(encoding)
      expect(compressed.headers.get("vary")).toBe("Accept-Encoding")

      const reader = compressed.body!.getReader()
      const decompressor =
        encoding === "br"
          ? createBrotliDecompress({ flush: constants.BROTLI_OPERATION_FLUSH })
          : createGunzip({ flush: constants.Z_SYNC_FLUSH })
      let decoded = ""
      decompressor.on("data", (chunk: Buffer) => {
        decoded += chunk.toString("utf8")
      })

      // Enqueue only the initial shell without closing the stream.
      controller.enqueue(encoder.encode(shell))

      // Read compressed chunk(s) until the shell decodes — all before close().
      while (!decoded.includes(shell)) {
        const next = await reader.read()
        if (next.done) throw new Error("stream closed before flushing shell")
        await new Promise<void>((resolve, reject) => {
          decompressor.write(Buffer.from(next.value), (err) =>
            err ? reject(err) : resolve(),
          )
        })
      }
      expect(decoded).toBe(shell)

      // Finish streaming the rest and verify the full document decodes cleanly.
      controller.enqueue(encoder.encode(tail))
      controller.close()

      for (;;) {
        const next = await reader.read()
        if (next.done) break
        await new Promise<void>((resolve, reject) => {
          decompressor.write(Buffer.from(next.value), (err) =>
            err ? reject(err) : resolve(),
          )
        })
      }
      await new Promise<void>((resolve, reject) => {
        decompressor.once("error", reject)
        decompressor.once("end", resolve)
        decompressor.end()
      })
      expect(decoded).toBe(shell + tail)
    },
  )
})
