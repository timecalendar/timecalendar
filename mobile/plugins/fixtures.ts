// Test-only loader for the pristine Expo SDK 58 templates in __fixtures__/.
// jest.requireActual: suites may mock node:fs, the fixtures must stay real.
const { readFileSync } = jest.requireActual<typeof import("node:fs")>("node:fs")
const { join } = jest.requireActual<typeof import("node:path")>("node:path")

export const readFixture = (name: "MainActivity.kt" | "Podfile") =>
  readFileSync(join(__dirname, "__fixtures__", "sdk58", name), "utf8")
