import assert from "node:assert/strict"
import test from "node:test"

import {
  pinch,
  playWithSingleRetry,
  shellQuotedUrl,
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

test("pinch clamps both fingers inside small and landscape viewports", () => {
  const decode = (report, slot) => {
    const base = 1 + slot * 6
    return {
      x: report[base + 2] | (report[base + 3] << 8),
      y: report[base + 4] | (report[base + 5] << 8),
    }
  }
  for (const screen of [
    { width: 720, height: 1280 },
    { width: 2400, height: 1080 },
    { width: 1280, height: 720 },
  ]) {
    const frames = pinch(screen, {
      durationMs: 3000,
      minGap: 250,
      maxGap: 2000,
    })
    for (const frame of frames) {
      for (const pointer of frame.pointers) {
        assert.ok(pointer.x >= 0 && pointer.x <= screen.width - 1)
        assert.ok(pointer.y >= 0 && pointer.y <= screen.height - 1)
      }
    }
    // Nothing wraps to 65xxx once serialized.
    const reports = toHidScript(frames, screen)
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .filter((event) => event.command === "report")
    for (const { report } of reports) {
      for (const slot of [0, 1]) {
        const { x, y } = decode(report, slot)
        assert.ok(x <= screen.width - 1, `x ${x} on ${screen.width}`)
        assert.ok(y <= screen.height - 1, `y ${y} on ${screen.height}`)
      }
    }
    const widest = frames[Math.floor((frames.length - 1) / 2)]
    assert.equal(widest.pointers[0].y, 0)
    assert.equal(widest.pointers[1].y, screen.height - 1)
  }
})

test("shellQuotedUrl single-quotes deep links and rejects what quoting cannot hold", () => {
  assert.equal(
    shellQuotedUrl(
      "timecalendar-perf://calendar?focusDate=2026-10-05&mode=week",
    ),
    "'timecalendar-perf://calendar?focusDate=2026-10-05&mode=week'",
  )
  for (const unsafe of [
    "timecalendar-perf://calendar?x=1'; reboot; '",
    "timecalendar-perf://calendar?x=1\nreboot",
    "timecalendar-perf://calendar?x=\u0000",
    "timecalendar-perf://calendar?x=\u007f",
    "; reboot",
    "",
    undefined,
  ]) {
    assert.throws(() => shellQuotedUrl(unsafe), /unsafe deep link/)
  }
})

test("a truncated hid run is retried once from reset counters and fails if truncated again", () => {
  const scripted = (results) => {
    const calls = []
    return {
      calls,
      play: () => {
        calls.push("play")
        return results.shift()
      },
      beforeRetry: () => calls.push("reset"),
    }
  }
  const full = scripted([1000])
  assert.deepEqual(playWithSingleRetry({ ...full, plannedMs: 1000 }), {
    achievedMs: 1000,
    retried: false,
  })
  assert.deepEqual(full.calls, ["play"])

  const once = scripted([120, 950])
  assert.deepEqual(playWithSingleRetry({ ...once, plannedMs: 1000 }), {
    achievedMs: 950,
    retried: true,
  })
  // The counters the truncated run touched are reset BEFORE the replay.
  assert.deepEqual(once.calls, ["play", "reset", "play"])

  const twice = scripted([120, 300])
  assert.throws(
    () => playWithSingleRetry({ ...twice, plannedMs: 1000 }),
    /hid exited early twice: 120 ms then 300 ms of 1000 ms planned/,
  )
  assert.deepEqual(twice.calls, ["play", "reset", "play"])
})
