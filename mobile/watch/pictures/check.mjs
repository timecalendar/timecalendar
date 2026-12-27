// Fails when a picture is missing, or does not show the app. The app says when it is drawn, but a
// busy simulator can still show a black screen under its clock, or the clock face.
//
//   node check.mjs <folder of the pictures> <file with one name per line> <picture of the face>
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"

/** `simctl` writes 8 bits per colour, not interlaced. */
function readPng(file) {
  const bytes = fs.readFileSync(file)
  const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  const channels = { 2: 3, 6: 4 }[bytes[25]]
  if (bytes[24] !== 8 || !channels || bytes[28] !== 0)
    throw new Error(`${file} is another kind of PNG`)
  const parts = []
  for (let at = 8; at < bytes.length; at += bytes.readUInt32BE(at) + 12)
    if (bytes.toString("latin1", at + 4, at + 8) === "IDAT")
      parts.push(bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at)))
  const packed = zlib.inflateSync(Buffer.concat(parts))

  const row = width * channels
  const pixels = Buffer.alloc(row * height)
  for (let y = 0, from = 0; y < height; y++) {
    const filter = packed[from++]
    for (let x = 0, at = y * row; x < row; x++, at++) {
      const left = x < channels ? 0 : pixels[at - channels]
      const up = y ? pixels[at - row] : 0
      const corner = y && x >= channels ? pixels[at - row - channels] : 0
      let guess = 0
      if (filter === 1) guess = left
      else if (filter === 2) guess = up
      else if (filter === 3) guess = (left + up) >> 1
      else if (filter === 4) {
        const toLeft = Math.abs(up - corner)
        const toUp = Math.abs(left - corner)
        const toCorner = Math.abs(left + up - 2 * corner)
        if (toLeft <= toUp && toLeft <= toCorner) guess = left
        else guess = toUp <= toCorner ? up : corner
      }
      pixels[at] = packed[from++] + guess
    }
  }
  return { width, height, channels, pixels }
}

/** The bright pixels, without the top: the system writes the hour there on a black screen too. */
function readBright(file) {
  const { width, height, channels, pixels } = readPng(file)
  const first = Math.floor(height * 0.2) * width
  const bright = new Uint8Array(width * height - first)
  for (let index = 0; index < bright.length; index++) {
    const at = (first + index) * channels
    if (Math.max(pixels[at], pixels[at + 1], pixels[at + 2]) > 100)
      bright[index] = 1
  }
  return bright
}

const count = (bright) => bright.reduce((sum, one) => sum + one, 0)

/** What is bright in both, as a part of what is bright in one of them. */
function likeness(one, other) {
  const both = count(one.map((bright, index) => bright & other[index]))
  return both / (count(one) + count(other) - both)
}

const [folder, list, faceFile] = process.argv.slice(2)
const names = fs.readFileSync(list, "utf8").split("\n").filter(Boolean)
const face = readBright(faceFile)
const problems = []
if (!names.length) problems.push("No picture was asked")
if (!count(face)) problems.push("The picture of the clock face is black")

for (const name of names) {
  const file = path.join(folder, `${name}.png`)
  if (!fs.existsSync(file)) {
    problems.push(`${name} is missing`)
    continue
  }
  const picture = readBright(file)
  if (count(picture) < picture.length * 0.002) problems.push(`${name} is black`)
  // The hour moves between the two pictures, so they are never equal. Two faces with other digits
  // have more than 0.26. Of the pictures of the app, the nearest to a face has 0.19.
  else if (likeness(face, picture) > 0.23)
    problems.push(`${name} shows the clock face`)
}
for (const problem of problems) console.log(problem)
console.log(`${names.length} pictures checked`)
process.exit(problems.length ? 1 : 0)
