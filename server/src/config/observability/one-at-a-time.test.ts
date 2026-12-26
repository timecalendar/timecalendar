import type { Logger } from "@nestjs/common"
import type { ObservableResult } from "@opentelemetry/api"
import { oneAtATime } from "./one-at-a-time"

const result = {} as ObservableResult
const warn = jest.fn()
const logger = { warn } as unknown as Logger

it("asks nothing new while the last question has no answer", async () => {
  let answer = () => {}
  const read = jest.fn(() => new Promise<void>((resolve) => (answer = resolve)))
  const observe = oneAtATime(logger, read)

  const first = observe(result)
  await observe(result)
  expect(read).toHaveBeenCalledTimes(1)

  answer()
  await first
  void observe(result)
  expect(read).toHaveBeenCalledTimes(2)
})

it("says that it failed, and asks again the next time", async () => {
  const read = jest.fn(() => Promise.reject(new Error("connection lost")))
  const observe = oneAtATime(logger, read)

  await expect(observe(result)).resolves.toBeUndefined()
  await observe(result)
  expect(read).toHaveBeenCalledTimes(2)
  expect(warn).toHaveBeenCalledWith(
    "A metric was not read: Error: connection lost",
  )
})
