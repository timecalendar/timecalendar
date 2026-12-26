/* oxlint-disable */
// @ts-nocheck
import { Profiler } from "react"

// Proof only, never merged: where the time of the JavaScript thread goes.

const stack = []
let books = new Map()
let drawn = new Map()

function add(book, name, ms) {
  const line = book.get(name)
  if (line) {
    line.n += 1
    line.ms += ms
  } else book.set(name, { n: 1, ms })
}

/** Runs `work` and counts its time, less the time of what is counted inside it. */
export function spent(name, work) {
  const frame = { child: 0 }
  stack.push(frame)
  const start = performance.now()
  try {
    return work()
  } finally {
    const all = performance.now() - start
    stack.pop()
    add(books, name, all - frame.child)
    const parent = stack[stack.length - 1]
    if (parent) parent.child += all
  }
}
globalThis.__spent = spent

/** What a part of the screen takes to draw, all it contains included. */
export function Draws({ id, children }) {
  return (
    <Profiler
      id={id}
      onRender={(name, _phase, actual) => add(drawn, name, actual)}
      {...(id === "app" && {
        onCommit: (_id, _phase, ms) => add(drawn, "app:layout-effects", ms),
        onPostCommit: (_id, _phase, ms) => add(drawn, "app:effects", ms),
      })}
    >
      {children}
    </Profiler>
  )
}

/** What was counted since the last call. */
export function takeSpent() {
  const taken = {
    spent: Object.fromEntries(books),
    drawn: Object.fromEntries(drawn),
  }
  books = new Map()
  drawn = new Map()
  return taken
}

const tableOf = (source) => {
  const text = source.replace(/["`]/g, "").toLowerCase()
  const found = /\b(?:from|into|update)\s+(?!\()(\w+)/.exec(text)
  const verb = text.trimStart().split(/\s/)[0]
  return `sql:${verb}:${found?.[1] ?? "-"}`
}

/** Counts what SQLite does, and the copy of its rows to JavaScript. */
export function timeDatabase(database) {
  if (!database.prepareSync) return
  const prepare = database.prepareSync.bind(database)
  database.prepareSync = (source) => {
    const name = tableOf(source)
    const statement = spent("sql:prepare", () => prepare(source))
    const native = statement.nativeStatement
    const timed = {}
    for (const method of [
      "runSync",
      "stepSync",
      "getAllSync",
      "resetSync",
      "getColumnNamesSync",
      "finalizeSync",
    ])
      timed[method] = (...args) => spent(name, () => native[method](...args))
    for (const method of [
      "runAsync",
      "stepAsync",
      "getAllAsync",
      "resetAsync",
      "getColumnNamesAsync",
      "finalizeAsync",
    ])
      timed[method] = (...args) => native[method](...args)
    statement.nativeStatement = timed
    return statement
  }
}
