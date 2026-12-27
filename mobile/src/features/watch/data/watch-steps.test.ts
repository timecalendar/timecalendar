import { addWatchStepsListener, getWatchSteps } from "./native-bridge"
import { followWatchSteps, readWatchSteps } from "./watch-steps"

jest.mock("./native-bridge", () => ({
  getWatchSteps: jest.fn(),
  addWatchStepsListener: jest.fn(() => ({ remove: () => undefined })),
}))

const AT = Date.UTC(2026, 11, 28, 8)
const read = (text: string | null) => {
  jest.mocked(getWatchSteps).mockResolvedValue(text)
  return readWatchSteps()
}

it("gives the steps of the watch as the ones of the phone, with the revision", async () => {
  const text = JSON.stringify([
    { name: "document stored", at: AT, revision: 1797000000000 },
    { name: "answer sent", at: AT + 5 },
    { name: "another answer", at: AT + 6, revision: null },
  ])
  const steps = [
    { name: "watch: document stored 1797000000000", at: AT },
    { name: "watch: answer sent", at: AT + 5 },
    { name: "watch: another answer", at: AT + 6 },
  ]
  await expect(read(text)).resolves.toEqual(steps)

  const listener = jest.fn()
  followWatchSteps(listener)
  jest.mocked(addWatchStepsListener).mock.lastCall![0](text)
  expect(listener).toHaveBeenCalledWith(steps)
})

it.each([
  ["nothing came", null],
  ["no JSON", "[{"],
  ["another shape", '{"name":"document stored"}'],
  ["null", "null"],
])("gives none for %s", async (_, text) => {
  await expect(read(text)).resolves.toEqual([])
})

it("leaves out a step without a name or without a time that a date can hold", async () => {
  const good = { name: "document stored", at: AT }
  const wrong = [null, 3, { at: AT }, { name: "a" }, { name: "b", at: 9e15 }]
  await expect(read(JSON.stringify([...wrong, good]))).resolves.toEqual([
    { name: "watch: document stored", at: AT },
  ])
})
