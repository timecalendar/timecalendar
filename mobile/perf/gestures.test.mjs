import assert from "node:assert/strict"
import test from "node:test"

import {
  pinch,
  swipeChain,
  toHidScript,
  verticalScroll,
} from "./lib/gestures.mjs"

const SCREEN = { width: 1080, height: 2400 }

function terminalVelocity(frames) {
  const liftIndex = frames.findIndex((frame) =>
    frame.pointers.some((pointer) => pointer.lifted),
  )
  assert.ok(liftIndex >= 2, "expected at least two moving frames before lift")
  const prev = frames[liftIndex - 2]
  const last = frames[liftIndex - 1]
  const dtSeconds = (last.atMs - prev.atMs) / 1000
  assert.ok(dtSeconds > 0)
  return {
    vx: (last.pointers[0].x - prev.pointers[0].x) / dtSeconds,
    vy: (last.pointers[0].y - prev.pointers[0].y) / dtSeconds,
    liftDelayMs: frames[liftIndex].atMs - last.atMs,
  }
}

test("horizontal and diagonal swipe chains release with non-zero fling velocity", () => {
  const flat = swipeChain(SCREEN, {
    directions: ["forward"],
    strokeMs: 150,
    gapMs: 150,
  })
  const flatRelease = terminalVelocity(flat)
  assert.ok(
    flatRelease.vx < -4000,
    `expected fast leftward release, got ${flatRelease.vx.toFixed(1)} px/s`,
  )
  assert.equal(flatRelease.liftDelayMs, 1)

  const diagonal = swipeChain(SCREEN, {
    directions: ["forward"],
    strokeMs: 150,
    gapMs: 1200,
    angleDegrees: 30,
  })
  const diagRelease = terminalVelocity(diagonal)
  assert.ok(
    diagRelease.vx < -4000,
    `expected fast diagonal release, got ${diagRelease.vx.toFixed(1)} px/s`,
  )
  assert.ok(Math.abs(diagRelease.vx) > Math.abs(diagRelease.vy) * 1.6)
})

test("verticalScroll releases in motion without decelerating to zero", () => {
  const frames = verticalScroll(SCREEN, {
    count: 2,
    strokeMs: 120,
    gapMs: 600,
  })
  const release = terminalVelocity(frames)
  assert.ok(
    release.vy < -4000,
    `expected fast upward scroll release, got ${release.vy.toFixed(1)} px/s`,
  )
  assert.equal(release.liftDelayMs, 1)
})

test("pinch keeps two pointers expanding then closing and serializes valid hid script", () => {
  const frames = pinch(SCREEN, { durationMs: 3000, minGap: 250, maxGap: 900 })
  const mid = frames[Math.floor((frames.length - 1) / 2)]
  assert.equal(mid.pointers.length, 2)
  const midGap = Math.abs(mid.pointers[1].y - mid.pointers[0].y)
  assert.ok(midGap > 850, `expected maxGap near 900, got ${midGap}`)

  const lines = toHidScript(frames, SCREEN).trim().split("\n")
  const parsed = lines.map((line) => JSON.parse(line))
  assert.equal(parsed[0].command, "register")
  assert.ok(
    parsed
      .filter((event) => event.command === "delay")
      .every((event) => event.duration > 0),
  )
})
