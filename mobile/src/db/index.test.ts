import "./index"

import { openDatabaseSync } from "expo-sqlite"
import { readFileSync } from "node:fs"
import path from "node:path"

it("opens the one database with a busy timeout and WAL performance pragmas", () => {
  const handle = (openDatabaseSync as jest.Mock).mock.results[0]?.value as {
    execSync: jest.Mock
  }
  expect(openDatabaseSync).toHaveBeenCalledWith("student-data.db", {
    enableChangeListener: true,
  })
  expect(handle.execSync).toHaveBeenCalledWith("PRAGMA busy_timeout = 5000;")
  expect(handle.execSync).toHaveBeenCalledWith(
    "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -8000;",
  )
})

// The native code of the iPhone looks at the file itself before it accepts a message in the
// background. With another name it would find none, and refuse every message.
it("has the name of the file that the native code of the iPhone looks at", () => {
  const [[name]] = (openDatabaseSync as jest.Mock).mock.calls as [[string]]
  const swift = readFileSync(
    path.join(
      __dirname,
      "../../modules/background-start/ios/BackgroundMessages.swift",
    ),
    "utf8",
  )
  expect(swift.match(/SQLite\/[\w.-]+/gu)).toEqual([`SQLite/${name}`])
})
