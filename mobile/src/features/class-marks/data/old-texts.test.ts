/** @jest-environment ./jest/node-environment.js */

import { globSync, readFileSync } from "node:fs"
import path from "node:path"

// The two texts belong to the versions before: the app reads them to import them, and
// never changes them, so that a phone can go back to the version before.

const ROOT = path.join(__dirname, "../../../..")

it("only the import reads the old texts of the marks, and nothing writes them", () => {
  const files = globSync("src/**/*.{ts,tsx}", { cwd: ROOT })
    .filter((file) => !/\.test\.tsx?$|^src\/test-support\//u.test(file))
    .filter((file) =>
      /\b(?:hiddenEvents|examOverrides)\.set\b|KEYS\.(?:hiddenEvents|examOverrides)\b/u.test(
        readFileSync(path.join(ROOT, file), "utf8"),
      ),
    )
  expect(files.toSorted()).toEqual([
    "src/features/class-marks/data/import.ts",
    // Fills a phone for the screenshots of the store, in a development build.
    "src/features/developer/data/screenshot-seed.ts",
    // The import of the old app, which writes the text once, before the first read.
    "src/features/legacy-migration/data/engine.ts",
    "src/features/legacy-migration/data/preferences.ts",
    "src/storage/index.ts",
    // The name of the text, among those the old app may still fill.
    "src/storage/migration-integrity.ts",
  ])
})
