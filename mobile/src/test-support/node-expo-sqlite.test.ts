/** @jest-environment ./jest/node-environment.js */

import { NodeExpoDatabase } from "./node-expo-sqlite"

const open = () => {
  const database = new NodeExpoDatabase()
  database.execSync("CREATE TABLE t (id INTEGER PRIMARY KEY, a TEXT)")
  return database
}

// expo-sqlite throws when rows are read again without a reset.
it("reads the rows of one execution once", () => {
  const database = open()
  database.runSync("INSERT INTO t (a) VALUES ('x'), ('y')")
  const statement = database.prepareSync("SELECT a FROM t")
  for (const result of [
    statement.executeSync([]),
    statement.executeForRawResultSync([]),
  ]) {
    expect(result.getFirstSync()).not.toBeNull()
    expect(() => result.getAllSync()).toThrow("cursor")
  }
})

it("says what a statement wrote, also when it returns rows", () => {
  const result = open()
    .prepareSync("INSERT INTO t (a) VALUES ('x'), ('y') RETURNING a")
    .executeSync([])
  expect(result).toMatchObject({ changes: 2, lastInsertRowId: 2 })
  expect(result.getAllSync()).toEqual([{ a: "x" }, { a: "y" }])
})
