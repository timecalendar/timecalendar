import { crc32, gunzipSync, inflateRawSync } from "node:zlib"
import {
  assembleSingleMemberGzip,
  crc32Combine,
  deflateRawSyncFlushAsync,
  deflateRawSyncFlushSync,
  inflateDeflatePartsAsync,
  toExactBuffer,
} from "./gzip-concat"

describe("gzip-concat", () => {
  describe("crc32Combine", () => {
    it("matches zlib.crc32 across varied lengths, empty buffers, and UTF-8 bytes", () => {
      const samples = [
        Buffer.alloc(0),
        Buffer.from("a", "utf8"),
        Buffer.from("[]", "utf8"),
        Buffer.from("Algèbre linéaire, Œuvre naïve 🎓📅🚀", "utf8"),
        Buffer.from("x".repeat(137), "utf8"),
        Buffer.from("TimeCalendar ".repeat(5_000), "utf8"),
      ]

      for (const a of samples) {
        for (const b of samples) {
          const expected = crc32(Buffer.concat([a, b]))
          const combined = crc32Combine(crc32(a), crc32(b), b.byteLength)
          expect(combined).toBe(expected)
        }
      }
    })

    it("handles sequential combinations of 50 chunks", () => {
      const buffers = Array.from({ length: 50 }, (_, i) =>
        Buffer.from(
          JSON.stringify({ idx: i, text: `Événement #${i} 🎓` }),
          "utf8",
        ),
      )
      const full = Buffer.concat(buffers)

      let rolling = 0
      let total = 0
      for (const buf of buffers) {
        rolling =
          total === 0
            ? crc32(buf)
            : crc32Combine(rolling, crc32(buf), buf.byteLength)
        total += buf.byteLength
      }

      expect(rolling).toBe(crc32(full))
    })
  })

  describe("assembleSingleMemberGzip", () => {
    const assertValidSingleMemberGzip = (
      gzipped: Buffer,
      expectedPlain: Buffer,
    ) => {
      // RFC 1952 magic bytes + deflate method
      expect(gzipped[0]).toBe(0x1f)
      expect(gzipped[1]).toBe(0x8b)
      expect(gzipped[2]).toBe(0x08)

      // Standard gzip decoder check
      expect(gunzipSync(gzipped)).toEqual(expectedPlain)

      // Single-member strict check: stripping 10-byte header and 8-byte trailer
      // must leave one single valid RFC 1951 deflate stream
      expect(inflateRawSync(gzipped.subarray(10, -8))).toEqual(expectedPlain)

      // Trailer CRC32 and ISIZE checks
      const trailerCrc = gzipped.readUInt32LE(gzipped.byteLength - 8)
      const trailerIsize = gzipped.readUInt32LE(gzipped.byteLength - 4)
      expect(trailerCrc).toBe(crc32(expectedPlain))
      expect(trailerIsize).toBe(expectedPlain.byteLength >>> 0)
    }

    it("produces a valid single-member gzip for empty input", () => {
      const gz = assembleSingleMemberGzip([])
      assertValidSingleMemberGzip(gz, Buffer.alloc(0))
    })

    it("produces a valid single-member gzip for empty JSON array []", () => {
      const parts = [
        deflateRawSyncFlushSync(Buffer.from("[", "utf8")),
        deflateRawSyncFlushSync(Buffer.from("]", "utf8")),
      ]
      const gz = assembleSingleMemberGzip(parts)
      assertValidSingleMemberGzip(gz, Buffer.from("[]", "utf8"))
    })

    it("assembles 1 to 50 chunks with multi-byte UTF-8 accents, emojis, and empty parts", async () => {
      const open = deflateRawSyncFlushSync(Buffer.from("[", "utf8"))
      const comma = deflateRawSyncFlushSync(Buffer.from(",", "utf8"))
      const close = deflateRawSyncFlushSync(Buffer.from("]", "utf8"))
      const empty = await deflateRawSyncFlushAsync(Buffer.alloc(0))

      for (const count of [1, 2, 5, 25, 50]) {
        const rawItems = Array.from({ length: count }, (_, i) =>
          Buffer.from(
            JSON.stringify({
              id: i,
              title: `Algèbre & Épreuve d'été #${i} 🎓📅🚀 "quote" \\slash`,
              notes: "Œuvre naïve à l'Université d'Orléans\nLigne 2",
            }),
            "utf8",
          ),
        )
        const deflatedItems = await Promise.all(
          rawItems.map((buf) => deflateRawSyncFlushAsync(buf)),
        )

        const parts = [open, empty]
        for (let i = 0; i < deflatedItems.length; i++) {
          if (i > 0) parts.push(comma)
          parts.push(deflatedItems[i])
        }
        parts.push(empty, close)

        const expected = Buffer.from(
          `[${rawItems.map((b) => b.toString("utf8")).join(",")}]`,
          "utf8",
        )
        const gz = assembleSingleMemberGzip(parts)
        assertValidSingleMemberGzip(gz, expected)

        const inflated = await inflateDeflatePartsAsync(parts)
        expect(inflated).toEqual(expected)
      }
    })

    it("inflates empty parts cleanly to an empty Buffer", async () => {
      const inflated = await inflateDeflatePartsAsync([])
      expect(inflated).toEqual(Buffer.alloc(0))
      expect(inflated.buffer.byteLength).toBe(0)
    })

    it("right-sizes small deflate, gzip, and inflated buffers so no zlib or pool slabs are retained", async () => {
      const small = Buffer.from(
        JSON.stringify({ id: "cal-1", events: [] }),
        "utf8",
      )
      const asyncPart = await deflateRawSyncFlushAsync(small)
      const syncPart = deflateRawSyncFlushSync(small)
      const gz = assembleSingleMemberGzip([asyncPart])
      const inflated = await inflateDeflatePartsAsync([asyncPart])
      const sliced = Buffer.allocUnsafe(16_384).subarray(16, 16 + 42)
      const detached = toExactBuffer(sliced)

      for (const buf of [
        asyncPart.rawDeflate,
        syncPart.rawDeflate,
        gz,
        inflated,
        detached,
      ]) {
        expect(buf.byteLength).toBeGreaterThan(0)
        expect(buf.byteOffset).toBe(0)
        expect(buf.buffer.byteLength).toBe(buf.byteLength)
      }
      expect(toExactBuffer(detached)).toBe(detached)
      expect(toExactBuffer(Buffer.alloc(0)).buffer.byteLength).toBe(0)
    })
  })
})
