import {
  finishMessage,
  getReceivedAt,
  isInBackground,
  startedByMessage,
} from "./native-bridge"

it("answers without the native part, which Android does not have", async () => {
  expect(startedByMessage()).toBe(false)
  expect(await isInBackground()).toBe(false)
  expect(getReceivedAt("id")).toBeNull()
  expect(() => finishMessage("id", "noData")).not.toThrow()
})
