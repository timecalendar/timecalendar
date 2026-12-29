/** @jest-environment ./jest/node-environment.js */

import { globSync, readFileSync } from "node:fs"
import path from "node:path"

// The text belongs to the old app: the import of its data saves it as it was, and the marks
// read it once.

const ROOT = path.join(__dirname, "../../../..")

it("only the marks read the hidden classes of the old app, and only its import writes them", () => {
  const files = globSync("src/**/*.{ts,tsx}", { cwd: ROOT })
    .filter((file) => !/\.test\.tsx?$|^src\/test-support\//u.test(file))
    .filter((file) =>
      /\bhiddenEvents\.set\b|KEYS\.hiddenEvents\b|\{ hiddenEvents \} = STORAGE_KEYS/u.test(
        readFileSync(path.join(ROOT, file), "utf8"),
      ),
    )
  expect(files.toSorted()).toEqual([
    "src/features/class-marks/data/import.ts",
    // Fills a phone for the screenshots of the store, in a development build.
    "src/features/developer/data/screenshot-seed.ts",
    // The import of the old app, which writes the text once.
    "src/features/legacy-migration/data/engine.ts",
    "src/features/legacy-migration/data/preferences.ts",
    "src/storage/index.ts",
    // The name of the text, among those the old app may still fill.
    "src/storage/migration-integrity.ts",
  ])
})
