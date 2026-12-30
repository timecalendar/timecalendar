import { brotliDecompressSync, gunzipSync } from "node:zlib"
import {
  acceptsGzip,
  brotliFastAsync,
  gzipFastAsync,
  pickEncoding,
} from "./accept-encoding"

describe("acceptsGzip", () => {
  it("accepts gzip with default or positive q-value", () => {
    expect(acceptsGzip("gzip, deflate, br")).toBe(true)
    expect(acceptsGzip("br, gzip;q=0.5")).toBe(true)
    expect(acceptsGzip(["deflate", "GZIP"])).toBe(true)
  })

  it("rejects absent gzip or gzip;q=0", () => {
    expect(acceptsGzip(undefined)).toBe(false)
    expect(acceptsGzip("")).toBe(false)
    expect(acceptsGzip("br, deflate")).toBe(false)
    expect(acceptsGzip("gzip;q=0")).toBe(false)
    expect(acceptsGzip("br, gzip; q=0.0, deflate")).toBe(false)
  })
})

describe("pickEncoding", () => {
  it("prefers br over gzip on equal positive q-values", () => {
    expect(pickEncoding("br, gzip")).toBe("br")
    expect(pickEncoding("gzip, deflate, br")).toBe("br")
    expect(pickEncoding("gzip;q=0.8, br;q=0.8")).toBe("br")
    expect(pickEncoding(["gzip", "BR"])).toBe("br")
    expect(pickEncoding("br")).toBe("br")
  })

  it("respects RFC 9110 q weights when gzip is preferred over br", () => {
    expect(pickEncoding("br;q=0.5, gzip;q=1")).toBe("gzip")
    expect(pickEncoding("br;q=0.2, gzip;q=0.9")).toBe("gzip")
    expect(pickEncoding("br;q=0, gzip;q=1")).toBe("gzip")
    expect(pickEncoding("br;q=0, gzip")).toBe("gzip")
    expect(pickEncoding("br; q=0.000, gzip; q=0.5")).toBe("gzip")
    expect(pickEncoding(["br;q=0", "gzip"])).toBe("gzip")
    expect(pickEncoding("gzip")).toBe("gzip")
  })

  it("respects RFC 9110 q weights when br is preferred over gzip", () => {
    expect(pickEncoding("gzip;q=0.5, br;q=0.8")).toBe("br")
    expect(pickEncoding("gzip;q=0, br;q=0.1")).toBe("br")
    expect(pickEncoding("BR; Q=0.8, GZIP; Q=0.2")).toBe("br")
  })

  it("falls back to identity when neither br nor gzip is allowed", () => {
    expect(pickEncoding(undefined)).toBe("identity")
    expect(pickEncoding("")).toBe("identity")
    expect(pickEncoding("identity")).toBe("identity")
    expect(pickEncoding("deflate")).toBe("identity")
    expect(pickEncoding("br;q=0")).toBe("identity")
    expect(pickEncoding("gzip;q=0")).toBe("identity")
    expect(pickEncoding("br;q=0, gzip;q=0")).toBe("identity")
    expect(pickEncoding("*")).toBe("identity")
  })
})

describe("gzipFastAsync and brotliFastAsync", () => {
  it("round-trips UTF-8 JSON payloads losslessly", async () => {
    const payload = Buffer.from(
      JSON.stringify({
        title: "Algèbre linéaire, Épreuve d'été à l'Université d'Orléans 🎓",
        items: Array.from({ length: 100 }, (_, i) => ({
          id: i,
          text: `Cours #${i} (Bâtiment Étoile)`,
        })),
      }),
      "utf8",
    )

    const [gz, br] = await Promise.all([
      gzipFastAsync(payload),
      brotliFastAsync(payload),
    ])

    expect(gunzipSync(gz)).toEqual(payload)
    expect(brotliDecompressSync(br)).toEqual(payload)
    expect(br.byteLength).toBeLessThan(gz.byteLength)
    expect(gz.byteOffset).toBe(0)
    expect(gz.buffer.byteLength).toBe(gz.byteLength)
    expect(br.byteOffset).toBe(0)
    expect(br.buffer.byteLength).toBe(br.byteLength)

    const tiny = Buffer.from('{"ok":true}', "utf8")
    const [tinyGz, tinyBr] = await Promise.all([
      gzipFastAsync(tiny),
      brotliFastAsync(tiny),
    ])
    expect(gunzipSync(tinyGz)).toEqual(tiny)
    expect(brotliDecompressSync(tinyBr)).toEqual(tiny)
    expect(tinyGz.byteOffset).toBe(0)
    expect(tinyGz.buffer.byteLength).toBe(tinyGz.byteLength)
    expect(tinyBr.byteOffset).toBe(0)
    expect(tinyBr.buffer.byteLength).toBe(tinyBr.byteLength)
  })
})
