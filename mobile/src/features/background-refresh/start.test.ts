import { setBackgroundMessageHandler } from "@react-native-firebase/messaging"

const mockOrder: string[] = []

jest.mock("../../../modules/background-start", () => ({
  recordBackgroundStep: (name: string) => mockOrder.push(name),
  recordsBackgroundSteps: () => true,
  getBackgroundSteps: () => [],
}))
jest.mock("expo-router/entry", () => {
  mockOrder.push("router")
  return {}
})

it("sets the background handler before the router, and records its call", async () => {
  const setHandler = jest.mocked(setBackgroundMessageHandler)
  setHandler.mockImplementation(() => void mockOrder.push("handler set"))

  const { main } = jest.requireActual<{ main: string }>("../../../package.json")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`../../../${main}`)

  expect(mockOrder).toEqual(["JavaScript started", "handler set", "router"])
  await setHandler.mock.lastCall![1]({} as never)
  expect(mockOrder.at(-1)).toBe("handler called")
})
