// SHA-256 (FIPS 180-4) written out, because the platforms offer no version both
// can call here: WebCrypto answers later (a promise), exists only on secure
// pages, and is absent from the phone's engine. The package takes no dependency
// either. It names a record, so it runs once per mark and never per class.

const ROUND_CONSTANTS = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

const WORDS = new Int32Array(64)
const HEX_LUT = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0"),
)
const MAX_SCRATCH_BYTES = 65_536
let scratch = new Uint8Array(1024)

/** The UTF-8 bytes of a text; half an emoji becomes U+FFFD, as everywhere. */
export function utf8Bytes(text: string): number[] {
  const bytes: number[] = []
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    if (c < 0x80) {
      bytes.push(c)
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1)
      if (low >= 0xdc00 && low <= 0xdfff) {
        i += 1
        const code = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00)
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f),
        )
      } else {
        bytes.push(0xef, 0xbf, 0xbd)
      }
    } else if (c >= 0xd800 && c <= 0xdfff) {
      bytes.push(0xef, 0xbf, 0xbd)
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    }
  }
  return bytes
}

const wordHex = (x: number): string =>
  (HEX_LUT[(x >>> 24) & 0xff] as string) +
  (HEX_LUT[(x >>> 16) & 0xff] as string) +
  (HEX_LUT[(x >>> 8) & 0xff] as string) +
  (HEX_LUT[x & 0xff] as string)

/** The SHA-256 of a text in UTF-8: 64 lower-case hexadecimal digits. */
export function sha256Hex(text: string): string {
  const maxBytes = text.length * 3 + 72
  let buf: Uint8Array
  if (maxBytes <= MAX_SCRATCH_BYTES) {
    if (scratch.length < maxBytes) {
      scratch = new Uint8Array(
        Math.min(MAX_SCRATCH_BYTES, Math.max(maxBytes, scratch.length * 2)),
      )
    }
    buf = scratch
  } else {
    buf = new Uint8Array(maxBytes)
  }

  let len = 0
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i)
    if (c < 0x80) {
      buf[len++] = c
    } else if (c < 0x800) {
      buf[len++] = 0xc0 | (c >> 6)
      buf[len++] = 0x80 | (c & 0x3f)
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1)
      if (low >= 0xdc00 && low <= 0xdfff) {
        i += 1
        const code = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00)
        buf[len++] = 0xf0 | (code >> 18)
        buf[len++] = 0x80 | ((code >> 12) & 0x3f)
        buf[len++] = 0x80 | ((code >> 6) & 0x3f)
        buf[len++] = 0x80 | (code & 0x3f)
      } else {
        buf[len++] = 0xef
        buf[len++] = 0xbf
        buf[len++] = 0xbd
      }
    } else if (c >= 0xd800 && c <= 0xdfff) {
      buf[len++] = 0xef
      buf[len++] = 0xbf
      buf[len++] = 0xbd
    } else {
      buf[len++] = 0xe0 | (c >> 12)
      buf[len++] = 0x80 | ((c >> 6) & 0x3f)
      buf[len++] = 0x80 | (c & 0x3f)
    }
  }

  const size = (Math.floor((len + 8) / 64) + 1) * 64
  const bitLenHi = Math.floor(len / 0x20000000)
  const bitLenLo = (len << 3) >>> 0
  buf[len] = 0x80
  buf.fill(0, len + 1, size - 8)
  buf[size - 8] = (bitLenHi >>> 24) & 0xff
  buf[size - 7] = (bitLenHi >>> 16) & 0xff
  buf[size - 6] = (bitLenHi >>> 8) & 0xff
  buf[size - 5] = bitLenHi & 0xff
  buf[size - 4] = (bitLenLo >>> 24) & 0xff
  buf[size - 3] = (bitLenLo >>> 16) & 0xff
  buf[size - 2] = (bitLenLo >>> 8) & 0xff
  buf[size - 1] = bitLenLo & 0xff

  let h0 = 0x6a09e667 | 0
  let h1 = 0xbb67ae85 | 0
  let h2 = 0x3c6ef372 | 0
  let h3 = 0xa54ff53a | 0
  let h4 = 0x510e527f | 0
  let h5 = 0x9b05688c | 0
  let h6 = 0x1f83d9ab | 0
  let h7 = 0x5be0cd19 | 0

  for (let block = 0; block < size; block += 64) {
    for (let i = 0; i < 16; i += 1) {
      const o = block + (i << 2)
      WORDS[i] =
        ((buf[o] as number) << 24) |
        ((buf[o + 1] as number) << 16) |
        ((buf[o + 2] as number) << 8) |
        (buf[o + 3] as number)
    }
    for (let i = 16; i < 64; i += 1) {
      const early = WORDS[i - 15] as number
      const late = WORDS[i - 2] as number
      const s0 =
        ((early >>> 7) | (early << 25)) ^
        ((early >>> 18) | (early << 14)) ^
        (early >>> 3)
      const s1 =
        ((late >>> 17) | (late << 15)) ^
        ((late >>> 19) | (late << 13)) ^
        (late >>> 10)
      WORDS[i] =
        ((WORDS[i - 16] as number) + s0 + (WORDS[i - 7] as number) + s1) | 0
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7
    for (let i = 0; i < 64; i += 1) {
      const s1 =
        ((e >>> 6) | (e << 26)) ^
        ((e >>> 11) | (e << 21)) ^
        ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const first =
        (h + s1 + ch + (ROUND_CONSTANTS[i] as number) + (WORDS[i] as number)) |
        0
      const s0 =
        ((a >>> 2) | (a << 30)) ^
        ((a >>> 13) | (a << 19)) ^
        ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const second = (s0 + maj) | 0
      h = g
      g = f
      f = e
      e = (d + first) | 0
      d = c
      c = b
      b = a
      a = (first + second) | 0
    }

    h0 = (h0 + a) | 0
    h1 = (h1 + b) | 0
    h2 = (h2 + c) | 0
    h3 = (h3 + d) | 0
    h4 = (h4 + e) | 0
    h5 = (h5 + f) | 0
    h6 = (h6 + g) | 0
    h7 = (h7 + h) | 0
  }

  return (
    wordHex(h0) +
    wordHex(h1) +
    wordHex(h2) +
    wordHex(h3) +
    wordHex(h4) +
    wordHex(h5) +
    wordHex(h6) +
    wordHex(h7)
  )
}
