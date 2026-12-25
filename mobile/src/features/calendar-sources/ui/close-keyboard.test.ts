import { KeyboardController } from "react-native-keyboard-controller"

import { closeKeyboard } from "./close-keyboard"

const dismiss = jest.mocked(KeyboardController.dismiss)

describe("closeKeyboard", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("waits for the end of the keyboard", async () => {
    let tellClosed = () => {}
    dismiss.mockReturnValueOnce(
      new Promise((resolve) => {
        tellClosed = resolve
      }),
    )
    const closed = jest.fn()
    void closeKeyboard().then(closed)
    await jest.advanceTimersByTimeAsync(500)
    expect(closed).not.toHaveBeenCalled()
    tellClosed()
    await jest.advanceTimersByTimeAsync(0)
    expect(closed).toHaveBeenCalledTimes(1)
  })

  it("goes on when the end is never told", async () => {
    dismiss.mockReturnValueOnce(new Promise(() => {}))
    const closed = jest.fn()
    void closeKeyboard().then(closed)
    await jest.advanceTimersByTimeAsync(1000)
    expect(closed).toHaveBeenCalledTimes(1)
  })
})
