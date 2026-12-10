// A small PNG reader and writer on node:zlib, so the store images can be
// framed without an image package: 8-bit grey, grey + alpha, RGB and RGBA,
// non-interlaced, which covers app icons, Chromium screenshots, `xcrun simctl
// io screenshot` and `adb exec-out screencap -p`. Every image this module
// writes is 8-bit RGB with no alpha channel, as the stores want.
import { deflateSync, inflateSync } from "node:zlib"

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const CHANNELS_OF_COLOR_TYPE = { 0: 1, 2: 3, 4: 2, 6: 4 }

/** @typedef {{ width: number, height: number, rgba: Uint8Array }} Image */

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes) {
  let c = 0xffffffff
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

function predict(filter, a, b, c) {
  switch (filter) {
    case 0:
      return 0
    case 1:
      return a
    case 2:
      return b
    case 3:
      return (a + b) >> 1
    case 4:
      return paeth(a, b, c)
    default:
      throw new Error(`bad PNG filter ${filter}`)
  }
}

/** Width, height, colour type and bit depth, from the IHDR chunk. */
export function pngHeader(buffer) {
  if (!buffer.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG")
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25],
    interlace: buffer[28],
  }
}

/** @returns {Image} */
export function decodePng(buffer) {
  const { width, height, bitDepth, colorType, interlace } = pngHeader(buffer)
  const channels = CHANNELS_OF_COLOR_TYPE[colorType]
  if (bitDepth !== 8 || channels === undefined || interlace !== 0)
    throw new Error(
      `unsupported PNG (bit depth ${bitDepth}, colour type ${colorType}, interlace ${interlace})`,
    )

  const chunks = []
  for (let offset = 8; offset < buffer.length;) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString("ascii", offset + 4, offset + 8)
    if (type === "IDAT")
      chunks.push(buffer.subarray(offset + 8, offset + 8 + length))
    if (type === "IEND") break
    offset += 12 + length
  }

  const raw = inflateSync(Buffer.concat(chunks))
  const stride = width * channels
  const pixels = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const row = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[row + x - channels] : 0
      const b = y > 0 ? pixels[row - stride + x] : 0
      const c = x >= channels && y > 0 ? pixels[row - stride + x - channels] : 0
      pixels[row + x] = (line[x] + predict(filter, a, b, c)) & 0xff
    }
  }

  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const p = i * channels
    const grey = channels <= 2
    rgba[i * 4] = pixels[p]
    rgba[i * 4 + 1] = grey ? pixels[p] : pixels[p + 1]
    rgba[i * 4 + 2] = grey ? pixels[p] : pixels[p + 2]
    rgba[i * 4 + 3] =
      channels === 2 ? pixels[p + 1] : channels === 4 ? pixels[p + 3] : 255
  }
  return { width, height, rgba }
}

/** Writes an opaque 8-bit RGB PNG; alpha is flattened over `background`. */
export function encodeOpaquePng(image, background = [255, 255, 255]) {
  const { width, height, rgba } = image
  const stride = width * 3
  const rgb = new Uint8Array(stride * height)
  for (let i = 0; i < width * height; i++) {
    const alpha = rgba[i * 4 + 3] / 255
    for (let c = 0; c < 3; c++)
      rgb[i * 3 + c] = Math.round(
        rgba[i * 4 + c] * alpha + background[c] * (1 - alpha),
      )
  }

  // Per row, the filter with the smallest sum of absolute residuals.
  const raw = Buffer.alloc((stride + 1) * height)
  const candidate = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    let best = { filter: 0, score: Infinity, bytes: new Uint8Array(stride) }
    for (let filter = 0; filter <= 4; filter++) {
      let score = 0
      for (let x = 0; x < stride; x++) {
        const value = rgb[y * stride + x]
        const a = x >= 3 ? rgb[y * stride + x - 3] : 0
        const b = y > 0 ? rgb[(y - 1) * stride + x] : 0
        const c = x >= 3 && y > 0 ? rgb[(y - 1) * stride + x - 3] : 0
        const residual = (value - predict(filter, a, b, c)) & 0xff
        candidate[x] = residual
        score += residual < 128 ? residual : 256 - residual
      }
      if (score < best.score) best = { filter, score, bytes: candidate.slice() }
    }
    raw[y * (stride + 1)] = best.filter
    raw.set(best.bytes, y * (stride + 1) + 1)
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // colour type: RGB, no alpha
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, "ascii"), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

/** One axis of an area-average resample (exact for downscales, linear-ish up). */
function resampleAxis(
  source,
  output,
  length,
  targetLength,
  count,
  read,
  write,
) {
  const scale = length / targetLength
  for (let line = 0; line < count; line++)
    for (let t = 0; t < targetLength; t++) {
      const start = t * scale
      const end = start + scale
      const sums = [0, 0, 0, 0]
      let weight = 0
      for (
        let s = Math.floor(start);
        s < Math.min(Math.ceil(end), length);
        s++
      ) {
        const w = Math.min(end, s + 1) - Math.max(start, s)
        if (w <= 0) continue
        const pixel = read(line, s)
        // Premultiply so transparent pixels don't bleed their colour.
        const alpha = source[pixel + 3]
        for (let c = 0; c < 3; c++) sums[c] += source[pixel + c] * alpha * w
        sums[3] += alpha * w
        weight += w
      }
      const target = write(line, t)
      const alpha = sums[3] / weight
      output[target + 3] = Math.round(alpha)
      for (let c = 0; c < 3; c++)
        output[target + c] = alpha === 0 ? 0 : Math.round(sums[c] / sums[3])
    }
}

/** @returns {Image} the image scaled to exactly `width` × `height`. */
export function resize(image, width, height) {
  if (image.width === width && image.height === height) return image
  const horizontal = new Uint8Array(width * image.height * 4)
  resampleAxis(
    image.rgba,
    horizontal,
    image.width,
    width,
    image.height,
    (y, x) => (y * image.width + x) * 4,
    (y, x) => (y * width + x) * 4,
  )
  const vertical = new Uint8Array(width * height * 4)
  resampleAxis(
    horizontal,
    vertical,
    image.height,
    height,
    width,
    (x, y) => (y * width + x) * 4,
    (x, y) => (y * width + x) * 4,
  )
  return { width, height, rgba: vertical }
}

/** The colour of the top-left pixel, the capture's own background. */
export function cornerColor(image) {
  return [image.rgba[0], image.rgba[1], image.rgba[2]]
}

/** Centres `image` on a `width` × `height` canvas of `color`. */
export function pad(image, width, height, color) {
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++)
    rgba.set([color[0], color[1], color[2], 255], i * 4)
  const left = Math.floor((width - image.width) / 2)
  const top = Math.floor((height - image.height) / 2)
  for (let y = 0; y < image.height; y++)
    rgba.set(
      image.rgba.subarray(y * image.width * 4, (y + 1) * image.width * 4),
      ((top + y) * width + left) * 4,
    )
  return { width, height, rgba }
}

/** Scales `image` to fit inside `width` × `height`, then pads to exactly that. */
export function fit(image, width, height, color = cornerColor(image)) {
  const scale = Math.min(width / image.width, height / image.height)
  const scaled = resize(
    image,
    Math.min(width, Math.round(image.width * scale)),
    Math.min(height, Math.round(image.height * scale)),
  )
  return pad(scaled, width, height, color)
}
