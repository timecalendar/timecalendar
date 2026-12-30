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
function drawPng(blocks: Block[], clock = SYSTEM_CLOCK): Buffer {
  const rows = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT)
  for (const [left, top, width, height] of [clock, ...blocks])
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

const SCREENS = {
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
} satisfies Record<string, Block[]>

const scene = (index: number): Block[] => [[5, 25, index, 9]]

// A simulator that draws SHOWS, one picture after the other, or with "scenes" another one for each
// scene. Without the app, it draws its face.
const FAKE_XCRUN = `#!/usr/bin/env bash
cd "$(dirname "$0")"
case "$2" in
  launch)
    echo app > state
    echo start >> starts
    echo "\${SIMCTL_CHILD_FACE_SCENE:-}" > face-scene
    [[ -z "$(cat face-scene)" && "\${SHOWS}" != never ]] || exit 0
    echo $(($(cat drawn) + 1)) > drawn
    touch "$SIMCTL_CHILD_PICTURE_DRAWN" ;;
  terminate) echo face > state ;;
  io)
    if [[ "$(cat state)" == face ]]; then cp face.png "$5"; exit; fi
    [[ "\${SHOWS}" != refused ]] || exit 1
    if [[ "\${SHOWS}" == scenes ]]; then cp "scene$(cat drawn).png" "$5"; exit; fi
    shows=(\${SHOWS})
    count=$(cat count)
    echo $((count + 1)) > count
    cp "\${shows[count % \${#shows[@]}]}.png" "$5" ;;
esac
`

// Time passes: the app draws the watch face that its file asks for.
const FAKE_SLEEP = `#!/usr/bin/env bash
cd "$(dirname "$0")"
file="$(cat face-scene 2>/dev/null)"
[[ -n "$file" ]] || exit 0
drawn="$(sed -n 's/^PICTURE_DRAWN=//p' "$file")"
[[ ! -e "$drawn" ]] || exit 0
echo $(($(cat drawn) + 1)) > drawn
touch "$drawn"
`

describe("the pictures of the watch app", () => {
  let root: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(tmpdir(), "watch-pictures-"))
    for (const folder of ["pictures", "contract/examples"])
      fs.cpSync(path.join(__dirname, folder), path.join(root, folder), {
        recursive: true,
      })
    const bin = path.join(root, "bin")
    fs.mkdirSync(bin)
    for (const [name, blocks] of Object.entries(SCREENS))
      fs.writeFileSync(path.join(bin, `${name}.png`), drawPng(blocks))
    for (let index = 1; index <= 56; index++)
      fs.writeFileSync(
        path.join(bin, `scene${index}.png`),
        drawPng(scene(index)),
      )
    fs.writeFileSync(path.join(bin, "count"), "0")
    fs.writeFileSync(path.join(bin, "drawn"), "0")
    const programs = { xcrun: FAKE_XCRUN, sleep: FAKE_SLEEP }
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
    const { status, stdout } = take("scenes", "fr-usual")
    expect(stdout).toBe("56 pictures checked\n")
    expect(status).toBe(0)
    const names = fs.readdirSync(path.join(root, "screens"))
    expect(names).toContain("fr-usual-00-start.png")
    expect(names).toContain("fr-usual-09-weekend.png")
    expect(names).toContain("fr-usual-33-pinned-tomorrow.png")
  })

  it("draw all the watch faces of a language in one start", () => {
    const { status, stdout } = take("scenes", "en-usual-face")
    expect(stdout).toBe("20 pictures checked\n")
    expect(status).toBe(0)
    const starts = fs.readFileSync(path.join(root, "bin/starts"), "utf8")
    expect(starts).toBe("start\n")
  })

  it("fail when all the watch faces are the same picture", () => {
    const { status, stdout } = take("app", "fr-one-color-face")
    expect(stdout).toContain("03-began-11-min-ago is the same picture as")
    expect(stdout).not.toContain("02-began-9-min-ago is the same")
    expect(status).toBe(1)
  })

  it("start the app again when a watch face was not drawn well", () => {
    const { status } = take(
      "loading black loading black loading black loading black app",
      "en-usual-face-01",
    )
    expect(status).toBe(1)
    const starts = fs.readFileSync(path.join(root, "bin/starts"), "utf8")
    expect(starts).toBe("start\nstart\nstart\n")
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

  /** Checks these pictures, each taken at another minute. */
  const check = (pictures: Record<string, Block[] | null>) => {
    const list = path.join(root, "names")
    fs.writeFileSync(list, `${Object.keys(pictures).join("\n")}\n`)
    Object.entries(pictures).forEach(([name, blocks], minute) => {
      const png = blocks && drawPng(blocks, [40, 2, 15, 3 + (minute % 10)])
      if (png) fs.writeFileSync(path.join(root, `${name}.png`), png)
    })
    const face = path.join(root, "bin/face.png")
    return spawnSync(
      process.execPath,
      [path.join(root, "pictures/check.mjs"), root, list, face],
      { encoding: "utf8" },
    )
  }

  it("reject a card behind the clock when tomorrow is pinned", () => {
    const name = "en-usual-33-pinned-tomorrow"
    expect(check({ [name]: SCREENS.app }).status).toBe(0)
    const { status, stdout } = check({
      [name]: [...SCREENS.app, [4, 5, 50, 7]],
    })
    expect(status).toBe(1)
    expect(stdout).toContain(`${name} shows a card behind the clock`)
  })

  it("fail when one of them is missing", () => {
    const { status, stdout } = check({
      "fr-usual-01-before": scene(1),
      "fr-usual-02-during": null,
    })
    expect(stdout).toBe("fr-usual-02-during is missing\n2 pictures checked\n")
    expect(status).toBe(1)
  })

  it("fail when every scene is the start picture", () => {
    const list = spawnSync(
      process.execPath,
      [path.join(root, "pictures/scenes.mjs"), root],
      { encoding: "utf8" },
    ).stdout
    const names = [...list.matchAll(/^\S+/gm)].map(([name]) => name)
    expect(names).toHaveLength(141)
    const { status, stdout } = check(
      Object.fromEntries(names.map((name) => [name, scene(1)])),
    )
    for (const size of ["fr-usual", "fr-largest", "en-usual", "en-largest"])
      expect(stdout).toContain(`${size}-03-exam-next is the same picture as`)
    expect(status).toBe(1)
  })

  it("can be the same for the scenes that have the same screen, and in another language", () => {
    const { status, stdout } = check({
      "fr-usual-00-start": scene(1),
      "fr-usual-02-during": scene(2),
      "fr-usual-16-nothing-received": scene(1),
      "fr-usual-25-all-day-gone": scene(2),
      "en-usual-01-before": scene(1),
    })
    expect(stdout).toBe("5 pictures checked\n")
    expect(status).toBe(0)
  })
})
