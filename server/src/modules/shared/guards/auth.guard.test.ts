import { ExecutionContext } from "@nestjs/common"
import { AuthGuard } from "modules/shared/guards/auth.guard"

const constants = { API_TOKEN: "" }
jest.mock("config/constants", () => ({
  get API_TOKEN() {
    return constants.API_TOKEN
  },
}))

const contextOf = (authorization?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  }) as unknown as ExecutionContext

describe("AuthGuard", () => {
  const guard = new AuthGuard()

  it.each([
    ["the token", "Bearer secret", true],
    ["another token", "Bearer other", false],
    ["another scheme", "Basic secret", false],
    ["no header", undefined, false],
  ])("answers a request with %s", (_name, authorization, allowed) => {
    constants.API_TOKEN = "secret"
    expect(guard.canActivate(contextOf(authorization))).toBe(allowed)
  })

  it.each(["Bearer ", "Bearer  x", "Bearer undefined"])(
    "refuses %j when the server has no token",
    (authorization) => {
      constants.API_TOKEN = ""
      expect(guard.canActivate(contextOf(authorization))).toBe(false)
    },
  )
})
