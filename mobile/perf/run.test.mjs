import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { playWithSingleRetry } from "./lib/gestures.mjs"
import { isDirectExecution, withTraceSession } from "./run.mjs"

// A fake Perfetto: tracks which sessions are running on the "device".
function fakeTracer() {
  const running = new Set()
  const log = []
  let next = 100
  return {
    running,
    log,
    start() {
      const pid = String(next++)
      running.add(pid)
      log.push(`start ${pid}`)
      return pid
    },
    async stop(pid) {
      running.delete(pid)
      log.push(`stop ${pid}`)
    },
    abort(pid) {
      running.delete(pid)
      log.push(`abort ${pid}`)
    },
  }
}

test("withTraceSession stops and pulls the session after a clean gesture", async () => {
  const tracer = fakeTracer()
  const result = await withTraceSession(tracer, async () => "ok")
  assert.equal(result, "ok")
  assert.deepEqual(tracer.log, ["start 100", "stop 100"])
  assert.equal(tracer.running.size, 0)
})

test("withTraceSession runs the body untraced when tracing is off", async () => {
  let restarted = false
  const result = await withTraceSession(null, async (restart) => {
    restart()
    restarted = true
    return 7
  })
  assert.equal(result, 7)
  assert.ok(restarted)
})

test("an hid retry aborts the first trace and records the replay in a fresh session", async () => {
  const tracer = fakeTracer()
  const achieved = [10, 1000]
  let resets = 0
  const gesture = await withTraceSession(tracer, async (restart) =>
    playWithSingleRetry({
      play: () => achieved.shift(),
      plannedMs: 1000,
      beforeRetry: () => {
        restart()
        resets += 1
      },
    }),
  )
  assert.deepEqual(gesture, { achievedMs: 1000, retried: true })
  assert.equal(resets, 1)
  assert.deepEqual(tracer.log, [
    "start 100",
    "abort 100",
    "start 101",
    "stop 101",
  ])
  assert.equal(tracer.running.size, 0)
})

test("a second hid early exit fails the run without leaking the session", async () => {
  const tracer = fakeTracer()
  const achieved = [10, 20]
  await assert.rejects(
    withTraceSession(tracer, async (restart) =>
      playWithSingleRetry({
        play: () => achieved.shift(),
        plannedMs: 1000,
        beforeRetry: restart,
      }),
    ),
    /hid exited early twice/,
  )
  assert.deepEqual(tracer.log, [
    "start 100",
    "abort 100",
    "start 101",
    "abort 101",
  ])
  assert.equal(tracer.running.size, 0)
})

test("a body error propagates even if the cleanup abort throws", async () => {
  const tracer = fakeTracer()
  tracer.abort = () => {
    throw new Error("adb gone")
  }
  await assert.rejects(
    withTraceSession(tracer, async () => {
      throw new Error("gesture failed")
    }),
    /gesture failed/,
  )
})

const runUrl = new URL("./run.mjs", import.meta.url).href
const runPath = fileURLToPath(runUrl)

test("isDirectExecution detects the script run by its own path", () => {
  assert.equal(isDirectExecution(runPath, runUrl), true)
})

test("isDirectExecution detects the script run through a symlink", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "perf-run-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const linkedDir = path.join(dir, "linked")
  fs.symlinkSync(path.dirname(runPath), linkedDir, "dir")
  assert.equal(isDirectExecution(path.join(linkedDir, "run.mjs"), runUrl), true)
  const linkedFile = path.join(dir, "run.mjs")
  fs.symlinkSync(runPath, linkedFile)
  assert.equal(isDirectExecution(linkedFile, runUrl), true)
})

test("isDirectExecution rejects an importer, a missing argv and a missing path", () => {
  assert.equal(isDirectExecution(fileURLToPath(import.meta.url), runUrl), false)
  assert.equal(isDirectExecution(undefined, runUrl), false)
  assert.equal(
    isDirectExecution(path.join(os.tmpdir(), "no-such-run.mjs"), runUrl),
    false,
  )
})
