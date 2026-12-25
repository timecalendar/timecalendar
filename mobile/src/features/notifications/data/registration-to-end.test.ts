import { disableFcmAndDeleteToken } from "@/firebase"
import { getString, setNumber, setString, STORAGE_KEYS } from "@/storage"

import {
  addRegisteredFcmToken,
  clearRegisteredFcmTokens,
  setPendingNativeTokenDelete,
} from "./prefs"
import {
  endRegistration,
  hasRegistrationToEnd,
  rememberRegistrationToEnd,
} from "./registration-to-end"
import { unsubscribeNotificationSubscription } from "./transport"

jest.mock("@/firebase", () => ({
  disableFcmAndDeleteToken: jest.fn(() => Promise.resolve()),
  disableFcmAutoInit: jest.fn(() => Promise.resolve()),
}))
jest.mock("./transport", () => ({
  unsubscribeNotificationSubscription: jest.fn(() => Promise.resolve()),
}))

const unsubscribe = jest.mocked(unsubscribeNotificationSubscription)
const { signal } = new AbortController()

const tokensLeft = () =>
  (
    JSON.parse(
      getString(STORAGE_KEYS.notificationRegistrationToEnd) ?? "{}",
    ) as { tokens?: string[] }
  ).tokens

beforeEach(async () => {
  await endRegistration(signal)
  clearRegisteredFcmTokens()
  setPendingNativeTokenDelete(false)
  jest.clearAllMocks()
})

it("remembers nothing on a phone that never registered", () => {
  rememberRegistrationToEnd()
  expect(hasRegistrationToEnd()).toBe(false)
})

it("ends each token at its generation, then deletes the one of the phone", async () => {
  addRegisteredFcmToken("old")
  addRegisteredFcmToken("new")
  setNumber(STORAGE_KEYS.notificationSyncGeneration, 7)
  rememberRegistrationToEnd()
  clearRegisteredFcmTokens()

  await endRegistration(signal)

  expect(unsubscribe.mock.calls).toEqual([
    ["old", signal, 7],
    ["new", signal, 7],
  ])
  expect(disableFcmAndDeleteToken).toHaveBeenCalledTimes(1)
  expect(hasRegistrationToEnd()).toBe(false)
})

it("keeps what is left to do when the network is lost on the way", async () => {
  addRegisteredFcmToken("old")
  addRegisteredFcmToken("new")
  rememberRegistrationToEnd()
  unsubscribe
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("offline"))

  await expect(endRegistration(signal)).rejects.toThrow("offline")
  expect(tokensLeft()).toEqual(["new"])
  expect(disableFcmAndDeleteToken).not.toHaveBeenCalled()

  jest
    .mocked(disableFcmAndDeleteToken)
    .mockRejectedValueOnce(new Error("offline"))
  await expect(endRegistration(signal)).rejects.toThrow("offline")
  expect(tokensLeft()).toEqual([])

  await endRegistration(signal)
  expect(hasRegistrationToEnd()).toBe(false)
})

it("still deletes the token of the phone when the note cannot be read", async () => {
  setString(STORAGE_KEYS.notificationRegistrationToEnd, "{")
  await endRegistration(signal)
  expect(unsubscribe).not.toHaveBeenCalled()
  expect(disableFcmAndDeleteToken).toHaveBeenCalledTimes(1)
  expect(hasRegistrationToEnd()).toBe(false)
})
