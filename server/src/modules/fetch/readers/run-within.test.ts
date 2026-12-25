import { runWithin } from "modules/fetch/readers/run-within"

describe("runWithin", () => {
  it("runs a task to its end", () => {
    const task = jest.fn()
    expect(runWithin(1000, task)).toBe(true)
    expect(task).toHaveBeenCalledTimes(1)
  })

  it("stops a RegExp that would run for years", () => {
    expect(
      runWithin(50, () => {
        ;/^(?:a+)+$/.test(`${"a".repeat(60)}!`)
      }),
    ).toBe(false)
  })

  it("lets the error of a task through", () => {
    expect(() =>
      runWithin(1000, () => {
        throw new TypeError("strange event")
      }),
    ).toThrow("strange event")
  })
})
