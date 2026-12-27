import { setBackgroundMessageHandler } from "@react-native-firebase/messaging"
import { AppRegistry } from "react-native"

const mockOrder: string[] = []

jest.mock("../../../modules/background-start", () => ({
  recordBackgroundStep: (name: string) => mockOrder.push(name),
  getReceivedAt: () => null,
  finishMessage: (messageId: string) => mockOrder.push(`${messageId} finished`),
  recordsBackgroundSteps: () => true,
  getBackgroundSteps: () => [],
}))
jest.mock("expo-router/entry", () => {
  mockOrder.push("router")
  return {}
})

it("sets the background handler and the gate before the router, and records the call", async () => {
  const setHandler = jest.mocked(setBackgroundMessageHandler)
  setHandler.mockImplementation(() => void mockOrder.push("handler set"))

  jest
    .spyOn(AppRegistry, "setWrapperComponentProvider")
    .mockImplementation(() => void mockOrder.push("gate"))

  const { main } = jest.requireActual<{ main: string }>("../../../package.json")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`../../../${main}`)

  expect(mockOrder).toEqual([
    "JavaScript started",
    "handler set",
    "gate",
    "router",
  ])
  await setHandler.mock.lastCall![1]({ messageId: "m-1" } as never)
  expect(mockOrder.slice(-2)).toEqual(["handler called", "m-1 finished"])
})
