import "./index"

import { openDatabaseSync } from "expo-sqlite"

it("opens the one database with a busy timeout so concurrent writers wait instead of failing", () => {
  const handle = (openDatabaseSync as jest.Mock).mock.results[0]?.value as {
    execSync: jest.Mock
  }
  expect(openDatabaseSync).toHaveBeenCalledWith("timecalendar.db", {
    enableChangeListener: true,
  })
  expect(handle.execSync).toHaveBeenCalledWith("PRAGMA journal_mode = WAL;")
  expect(handle.execSync).toHaveBeenCalledWith("PRAGMA synchronous = NORMAL;")
  expect(handle.execSync).toHaveBeenCalledWith("PRAGMA busy_timeout = 5000;")
})
