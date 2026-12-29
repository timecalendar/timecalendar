import "./index"

import { openDatabaseSync } from "expo-sqlite"
import { readFileSync } from "node:fs"
import path from "node:path"

it("opens the one database with a busy timeout so concurrent writers wait instead of failing", () => {
  const handle = (openDatabaseSync as jest.Mock).mock.results[0]?.value as {
    execSync: jest.Mock
  }
  expect(openDatabaseSync).toHaveBeenCalledWith("student-data.db", {
    enableChangeListener: true,
  })
  expect(handle.execSync).toHaveBeenCalledWith("PRAGMA busy_timeout = 5000;")
})

// Before the first unlock of an iPhone the native code looks at the file itself. With
// another name it would find none, and think that the data can be read.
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
