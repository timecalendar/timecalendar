import { promisify } from "node:util"
import {
  constants as zlibConstants,
  crc32,
  deflateRaw,
  deflateRawSync,
  inflateRaw,
} from "node:zlib"

export type DeflatePart = {
  /** Byte-aligned non-final RFC 1951 deflate stream (`Z_SYNC_FLUSH`). */
  rawDeflate: Buffer
  /** IEEE 802.3 CRC-32 of the uncompressed bytes. */
  crc32: number
  /** Exact UTF-8 byte length of the uncompressed bytes. */
  uncompressedBytes: number
}

const deflateRawPromise = promisify(deflateRaw)
const inflateRawPromise = promisify(inflateRaw)

const EMPTY_BUFFER = Buffer.alloc(0)

/**
 * Ensures `buf` owns a dedicated, exact-sized `ArrayBuffer`
 * (`buf.buffer.byteLength === buf.byteLength`) so small slices of Node's
 * 16 KiB async zlib slabs or 8 KiB `Buffer` pool do not retain oversized
 * backing stores in long-lived caches.
 */
export const toExactBuffer = (buf: Buffer): Buffer => {
  if (buf.byteLength === 0) return EMPTY_BUFFER
  if (buf.byteOffset === 0 && buf.buffer.byteLength === buf.byteLength) {
    return buf
  }
  const exact = Buffer.allocUnsafeSlow(buf.byteLength)
  buf.copy(exact)
  return exact
}

// Standard 10-byte RFC 1952 gzip header (deflate, no flags, mtime=0, xfl=0, os=unknown).
const GZIP_HEADER = Buffer.from([
  0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff,
])

// Final empty fixed-Huffman RFC 1951 block (`BFINAL=1, BTYPE=01, EOB=256`).
// Identical to `deflateRawSync(Buffer.alloc(0), { level: 1 })`.
const DEFLATE_FINAL_EMPTY_BLOCK = Buffer.from([0x03, 0x00])

const SYNC_FLUSH_OPTIONS = {
  level: 1,
  finishFlush: zlibConstants.Z_SYNC_FLUSH,
}

const gf2MatrixTimes = (mat: Uint32Array, vec: number): number => {
  let sum = 0
  let v = vec >>> 0
  let i = 0
  while (v !== 0) {
    if (v & 1) {
      sum ^= mat[i]
    }
    v >>>= 1
    i++
  }
  return sum >>> 0
}

const gf2MatrixSquare = (mat: Uint32Array): Uint32Array => {
  const squared = new Uint32Array(32)
  for (let n = 0; n < 32; n++) {
    squared[n] = gf2MatrixTimes(mat, mat[n])
  }
  return squared
}

// Precompute GF(2) CRC-32 advancement matrices for 2^k zero bytes (k = 0..31).
const ZERO_BYTE_MATRICES: readonly Uint32Array[] = (() => {
  const odd = new Uint32Array(32)
  odd[0] = 0xedb88320
  for (let n = 1; n < 32; n++) {
    odd[n] = (1 << (n - 1)) >>> 0
  }
  // 1 bit -> 2 bits -> 4 bits -> 8 bits (1 byte)
  const twoBits = gf2MatrixSquare(odd)
  const fourBits = gf2MatrixSquare(twoBits)
  const matrices: Uint32Array[] = [gf2MatrixSquare(fourBits)]
  for (let k = 1; k < 32; k++) {
    matrices.push(gf2MatrixSquare(matrices[k - 1]))
  }
  return matrices
})()

/**
 * Combines two IEEE 802.3 CRC-32 checksums into the CRC-32 of their
 * concatenation (`crc32(buf1 || buf2)`), in O(log len2) bit operations.
 */
export const crc32Combine = (
  crc1: number,
  crc2: number,
  len2: number,
): number => {
  if (len2 <= 0) return crc1 >>> 0
  let crc = crc1 >>> 0
  let remaining = len2 >>> 0
  let bit = 0
  while (remaining !== 0) {
    if (remaining & 1) {
      crc = gf2MatrixTimes(ZERO_BYTE_MATRICES[bit], crc)
    }
    remaining >>>= 1
    bit++
  }
  return (crc ^ crc2) >>> 0
}

/**
 * Compresses `input` into a byte-aligned, non-final RFC 1951 deflate part on
 * the libuv worker pool so it can later be assembled into a single-member
 * RFC 1952 gzip stream without re-deflating.
 */
export const deflateRawSyncFlushAsync = async (
  input: Buffer,
): Promise<DeflatePart> => {
  if (input.byteLength === 0) {
    return { rawDeflate: EMPTY_BUFFER, crc32: 0, uncompressedBytes: 0 }
  }
  const rawDeflate = toExactBuffer(
    await deflateRawPromise(input, SYNC_FLUSH_OPTIONS),
  )
  return {
    rawDeflate,
    crc32: crc32(input),
    uncompressedBytes: input.byteLength,
  }
}

/**
 * Synchronous variant of `deflateRawSyncFlushAsync`, intended for tiny static
 * JSON punctuation tokens and small metadata buffers.
 */
export const deflateRawSyncFlushSync = (input: Buffer): DeflatePart => {
  if (input.byteLength === 0) {
    return { rawDeflate: EMPTY_BUFFER, crc32: 0, uncompressedBytes: 0 }
  }
  return {
    rawDeflate: toExactBuffer(deflateRawSync(input, SYNC_FLUSH_OPTIONS)),
    crc32: crc32(input),
    uncompressedBytes: input.byteLength,
  }
}

/**
 * Assembles pre-deflated `Z_SYNC_FLUSH` parts into a single standard RFC 1952
 * single-member gzip stream with exact combined CRC-32 and ISIZE trailer.
 */
export const assembleSingleMemberGzip = (
  parts: readonly DeflatePart[],
): Buffer => {
  let deflateBytes = 0
  let combinedCrc = 0
  let totalUncompressedBytes = 0

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    deflateBytes += part.rawDeflate.byteLength
    if (part.uncompressedBytes > 0) {
      combinedCrc =
        totalUncompressedBytes === 0
          ? part.crc32 >>> 0
          : crc32Combine(combinedCrc, part.crc32, part.uncompressedBytes)
      totalUncompressedBytes += part.uncompressedBytes
    }
  }

  const out = Buffer.allocUnsafeSlow(
    GZIP_HEADER.byteLength +
      deflateBytes +
      DEFLATE_FINAL_EMPTY_BLOCK.byteLength +
      8,
  )
  let offset = 0
  GZIP_HEADER.copy(out, offset)
  offset += GZIP_HEADER.byteLength

  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].rawDeflate
    if (raw.byteLength > 0) {
      raw.copy(out, offset)
      offset += raw.byteLength
    }
  }

  DEFLATE_FINAL_EMPTY_BLOCK.copy(out, offset)
  offset += DEFLATE_FINAL_EMPTY_BLOCK.byteLength

  out.writeUInt32LE(combinedCrc >>> 0, offset)
  out.writeUInt32LE(totalUncompressedBytes >>> 0, offset + 4)

  return out
}

/**
 * Reconstructs the uncompressed byte buffer from pre-deflated `Z_SYNC_FLUSH`
 * parts in a single non-blocking `inflateRaw` call on the libuv worker pool.
 */
export const inflateDeflatePartsAsync = async (
  parts: readonly DeflatePart[],
): Promise<Buffer> => {
  let deflateBytes = 0
  let totalUncompressedBytes = 0
  for (let i = 0; i < parts.length; i++) {
    deflateBytes += parts[i].rawDeflate.byteLength
    totalUncompressedBytes += parts[i].uncompressedBytes
  }
  if (totalUncompressedBytes === 0) {
    return EMPTY_BUFFER
  }

  const rawStream = Buffer.allocUnsafe(
    deflateBytes + DEFLATE_FINAL_EMPTY_BLOCK.byteLength,
  )
  let offset = 0
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].rawDeflate
    if (raw.byteLength > 0) {
      raw.copy(rawStream, offset)
      offset += raw.byteLength
    }
  }
  DEFLATE_FINAL_EMPTY_BLOCK.copy(rawStream, offset)

  return toExactBuffer(await inflateRawPromise(rawStream))
}
