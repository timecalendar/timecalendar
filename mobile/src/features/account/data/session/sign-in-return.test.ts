import { signIn } from "."
import { redirectSignInReturn } from "./sign-in-return"

jest.mock(".", () => ({ signIn: { receive: jest.fn() } }))
jest.mock("expo-application", () => ({ applicationId: "app.test" }))
jest.mock("@/features/environment/data", () => ({
  getEffectiveBackendEnvironment: () => "local",
}))

const receive = jest.mocked(signIn.receive)
const RETURN = "app.test://oauth/callback?state=a&code=b"

const visit = (isAwaited: boolean) => ({
  isAwaited,
  result: Promise.resolve("signedIn" as const),
})

it.each(["/", "/event-details/1?code=a", "app.test://activity", ""])(
  "gives %p back at once, not in a promise",
  (path) => {
    expect(redirectSignInReturn({ path, initial: true })).toBe(path)
    expect(receive).not.toHaveBeenCalled()
  },
)

it("opens the account screen when the return opens the app again", async () => {
  receive.mockResolvedValue(visit(false))
  expect(await redirectSignInReturn({ path: RETURN, initial: true })).toBe(
    "/account",
  )
  expect(receive).toHaveBeenCalledWith(RETURN)
})

it("goes nowhere when the screen is waiting for it", async () => {
  receive.mockResolvedValue(visit(true))
  expect(
    await redirectSignInReturn({ path: RETURN, initial: false }),
  ).toBeNull()
})

it("goes nowhere, or Home at the start, with a return nobody asked for", async () => {
  receive.mockResolvedValue(null)
  expect(
    await redirectSignInReturn({ path: RETURN, initial: false }),
  ).toBeNull()
  expect(await redirectSignInReturn({ path: RETURN, initial: true })).toBe("/")
})
