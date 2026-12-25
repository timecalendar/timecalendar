import { expect, it } from "vitest"
import { createMemoryStorage } from "../../../src/sync/testing"
import { ALL_CASES } from "./allCases"
import { runCase } from "./runCase"

it("plays a script on the storage of an app", async () => {
  const one = ALL_CASES.find(({ script }) => script.devices > 1)!
  const written: number[] = []
  const { failure } = await runCase(one, {
    createStorage: () => {
      const storage = createMemoryStorage({ keeps: "device" })
      const index = written.push(0) - 1
      return {
        ...storage,
        apply: (operations, revision) => {
          written[index]! += 1
          return storage.apply(operations, revision)
        },
      }
    },
  })
  expect(failure).toBeNull()
  // One for each device at least, and each of them is used.
  expect(written.length).toBeGreaterThanOrEqual(one.script.devices)
  expect(Math.min(...written)).toBeGreaterThan(0)
})
