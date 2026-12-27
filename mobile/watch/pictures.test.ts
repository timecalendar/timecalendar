import { spawnSync } from "node:child_process"
import fs from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import zlib from "node:zlib"

const WIDTH = 60
const HEIGHT = 80

type Block = [left: number, top: number, width: number, height: number]

const SYSTEM_CLOCK: Block = [40, 2, 15, 6]

/** A black screen with the system clock at its top, and white blocks. */
function drawPng(blocks: Block[]): Buffer {
  const rows = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT)
  for (const [left, top, width, height] of [SYSTEM_CLOCK, ...blocks])
    for (let y = top; y < top + height; y++) {
      const at = y * (WIDTH * 3 + 1) + 1 + left * 3
      rows.fill(255, at, at + width * 3)
    }
  const chunk = (type: string, data: Buffer) => {
    const size = Buffer.alloc(4)
    size.writeUInt32BE(data.length)
    // Nobody reads the sum at its end.
    return Buffer.concat([size, Buffer.from(type), data, Buffer.alloc(4)])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(WIDTH, 0)
  header.writeUInt32BE(HEIGHT, 4)
  header.set([8, 2], 8)
  return Buffer.concat([
    Buffer.alloc(8),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const SCREENS: Record<string, Block[]> = {
  black: [],
  app: [
    [5, 25, 40, 4],
    [5, 35, 50, 20],
  ],
  loading: [[25, 60, 10, 10]],
  // The hand moves between the two.
  face: [
    [10, 20, 2, 55],
    [30, 30, 20, 2],
  ],
  faceLater: [
    [10, 20, 2, 55],
    [30, 40, 2, 20],
  ],
}

// A simulator that draws SHOWS, one picture after the other, and its face without the app.
const FAKE_XCRUN = `#!/usr/bin/env bash
cd "$(dirname "$0")"
case "$2" in
  launch)
    echo app > state
    [[ "\${SHOWS}" == never ]] || touch "$SIMCTL_CHILD_PICTURE_DRAWN" ;;
  terminate) echo face > state ;;
  io)
    if [[ "$(cat state)" == face ]]; then cp face.png "$5"; exit; fi
    [[ "\${SHOWS}" != refused ]] || exit 1
    shows=(\${SHOWS})
    count=$(cat count)
    echo $((count + 1)) > count
    cp "\${shows[count % \${#shows[@]}]}.png" "$5" ;;
esac
`

describe("the pictures of the watch app", () => {
  let root: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(tmpdir(), "watch-pictures-"))
    fs.cpSync(path.join(__dirname, "pictures"), path.join(root, "pictures"), {
      recursive: true,
    })
    const bin = path.join(root, "bin")
    fs.mkdirSync(bin)
    for (const [name, blocks] of Object.entries(SCREENS))
      fs.writeFileSync(path.join(bin, `${name}.png`), drawPng(blocks))
    fs.writeFileSync(path.join(bin, "count"), "0")
    const programs = { xcrun: FAKE_XCRUN, sleep: "#!/bin/sh\n" }
    for (const [name, script] of Object.entries(programs))
      fs.writeFileSync(path.join(bin, name), script, { mode: 0o755 })
  })

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

  /** Takes the pictures of a simulator that shows this. */
  const take = (shows: string, only = "fr-usual-01") =>
    spawnSync(
      path.join(root, "pictures/take.sh"),
      ["watch", "com.example.app", path.join(root, "screens"), only],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${path.join(root, "bin")}:${process.env.PATH}`,
          SHOWS: shows,
        },
      },
    )

  it("are there, and show the app", () => {
    const { status, stdout } = take("app", "fr-usual-0")
    expect(stdout).toMatch(/^1\d pictures checked\n$/)
    expect(status).toBe(0)
    const names = fs.readdirSync(path.join(root, "screens"))
    expect(names).toContain("fr-usual-00-start.png")
    expect(names).toContain("fr-usual-09-weekend.png")
  })

  it("wait for a screen that does not move any more", () => {
    expect(take("loading face app app app app").status).toBe(0)
  })

  it.each([
    ["the app never says that it is drawn", "never", "did not show"],
    ["the simulator gives no picture", "refused", "did not show"],
    ["the icon turns for ever", "loading black", "did not show"],
    ["the screen is black", "black", "fr-usual-01-before is black"],
    [
      "the simulator shows the clock face",
      "faceLater",
      "fr-usual-01-before shows the clock face",
    ],
  ])("fail when %s", (_, shows, message) => {
    const { status, stdout } = take(shows)
    expect(stdout).toContain(message)
    expect(status).toBe(1)
  })

  it("fail when the list of scenes fails, also after its first lines", () => {
    fs.appendFileSync(
      path.join(root, "pictures/scenes.mjs"),
      '\nthrow new Error("No list")\n',
    )
    expect(take("app").status).not.toBe(0)
  })

  it("fail when no scene has the name that was asked", () => {
    expect(take("app", "fr-usuel").status).toBe(1)
  })

  it("fail when one of them is missing", () => {
    take("app")
    const list = path.join(root, "names")
    fs.writeFileSync(list, "fr-usual-01-before\nfr-usual-02-during\n")
    const { status, stdout } = spawnSync(
      process.execPath,
      [
        path.join(root, "pictures/check.mjs"),
        path.join(root, "screens"),
        list,
        path.join(root, "screens/face.png"),
      ],
      { encoding: "utf8" },
    )
    expect(stdout).toBe("fr-usual-02-during is missing\n2 pictures checked\n")
    expect(status).toBe(1)
  })
})
