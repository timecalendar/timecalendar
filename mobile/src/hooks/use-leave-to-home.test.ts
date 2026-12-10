import { renderHook } from "@testing-library/react-native"
import { router } from "expo-router"

import { useLeaveToHome } from "./use-leave-to-home"

jest.mock("expo-router", () => ({
  router: { canDismiss: jest.fn(), dismissTo: jest.fn(), replace: jest.fn() },
}))

const mockCanDismiss = router.canDismiss as jest.Mock

beforeEach(() => jest.clearAllMocks())

it("pops to the existing tabs when something is beneath", async () => {
  mockCanDismiss.mockReturnValue(true)
  await renderHook(() => useLeaveToHome())
  expect(router.dismissTo).toHaveBeenCalledWith("/")
  expect(router.replace).not.toHaveBeenCalled()
})

it("replaces the route with Home when it is alone", async () => {
  mockCanDismiss.mockReturnValue(false)
  await renderHook(() => useLeaveToHome())
  expect(router.replace).toHaveBeenCalledWith("/")
  expect(router.dismissTo).not.toHaveBeenCalled()
})
