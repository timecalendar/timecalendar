import { createHiddenWork, QUIET_MS, touchesOfApp } from "./hidden-calendar"

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

const two = () => {
  const [first, second] = [createHiddenWork(), createHiddenWork()]
  return { first, second, one: jest.fn(), other: jest.fn() }
}

it("does the last work of each Calendar once, in the same quiet moment", () => {
  const { first, second, one, other } = two()
  const replaced = jest.fn()
  first.wait(replaced)
  jest.advanceTimersByTime(QUIET_MS - 1)
  first.wait(one)
  second.wait(other)
  touchesOfApp.onTouchEnd()
  jest.advanceTimersByTime(QUIET_MS - 1)
  expect(one).not.toHaveBeenCalled()
  jest.advanceTimersByTime(1)
  expect(one).toHaveBeenCalledTimes(1)
  expect(other).toHaveBeenCalledTimes(1)
  jest.advanceTimersByTime(QUIET_MS * 3)
  expect(one).toHaveBeenCalledTimes(1)
  expect(replaced).not.toHaveBeenCalled()
})

it("does the work of the others when one fails, and says so", () => {
  const { first, second, other } = two()
  first.wait(() => {
    throw new Error("disk full")
  })
  second.wait(other)
  expect(() => jest.advanceTimersByTime(QUIET_MS)).toThrow("disk full")
  expect(other).toHaveBeenCalledTimes(1)
})

it("forgets the work of a Calendar that another one closed", () => {
  const { first, second, other } = two()
  first.wait(() => second.cancel())
  second.wait(other)
  jest.advanceTimersByTime(QUIET_MS * 2)
  expect(other).not.toHaveBeenCalled()
})

it("waits a whole quiet moment again after everything was cancelled", () => {
  const { first, one } = two()
  first.wait(one)
  jest.advanceTimersByTime(QUIET_MS - 1)
  first.cancel()
  first.wait(one)
  jest.advanceTimersByTime(QUIET_MS - 1)
  expect(one).not.toHaveBeenCalled()
  jest.advanceTimersByTime(1)
  expect(one).toHaveBeenCalledTimes(1)
})

it("does the work of a change that comes after an earlier one was done", () => {
  const { first, one, other } = two()
  first.wait(one)
  jest.advanceTimersByTime(QUIET_MS)
  first.wait(other)
  jest.advanceTimersByTime(QUIET_MS)
  expect(other).toHaveBeenCalledTimes(1)
})
