/** @jest-environment ./jest/node-environment.js */
import fs from "node:fs"
import path from "node:path"

import type { WatchDocumentV1 } from "@/features/watch/data/document"
import {
  DOCUMENT,
  EVENT,
  expectWatchDocument,
  wrongFields,
} from "@/test-support/watch-document"

// The Swift tests say what the watch shows for these documents. This one says that the
// iPhone could have sent them.

const FOLDER = path.join(__dirname, "examples")
const EXAMPLES = fs.readdirSync(FOLDER).map((file) => {
  const text = fs.readFileSync(path.join(FOLDER, file), "utf8")
  const { document } = JSON.parse(text) as { document: WatchDocumentV1 }
  return { file, document }
})

it("finds the examples", () => {
  expect(EXAMPLES.length).toBeGreaterThanOrEqual(9)
})

it.each([
  ["a number as text", { tasksLeft: "2" }],
  ["a boolean as text", { isExam: "false" }],
  ["a teacher without a list", { teachers: "Mme Exemple" }],
  ["no text and no null", { title: undefined }],
  ["a field of another version", { note: "" }],
])("notices %s in an event", (_, change) => {
  const document = EXAMPLES.find(
    ({ file }) => file === "overlaps.json",
  )!.document
  const events = document.events.map((event) => ({ ...event, ...change }))
  expect(wrongFields(EVENT, events[0]!)).toEqual(Object.keys(change))
  expect(wrongFields(DOCUMENT, { ...document, events })).toEqual(["events"])
})

it.each(EXAMPLES)(
  "$file has the fields of the version, no other, and sorted events",
  ({ document }) => expectWatchDocument(document),
)
