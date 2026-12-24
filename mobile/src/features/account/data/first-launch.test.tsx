import { renderHook } from "@testing-library/react-native"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import type { PropsWithChildren } from "react"

import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { markFirstLaunchOnboardingHandled } from "@/features/onboarding/store"
import { remove, STORAGE_KEYS } from "@/storage"

import { AccountProvider } from "./account-context"
import { useOffersFirstLaunchSignIn } from "./first-launch"
import { useIsAccountOffered } from "./use-is-account-offered"

jest.mock("@/features/legacy-migration", () => ({
  isLegacyMigrationPending: jest.fn(() => false),
}))
jest.mock("./use-is-account-offered", () => ({
  useIsAccountOffered: jest.fn(() => true),
}))

const offered = jest.mocked(useIsAccountOffered)

const isShown = async (state = STATES.signedOut as object) => {
  const client = createStandInClient({ state } as never)
  const wrapper = ({ children }: PropsWithChildren) => (
    <AccountProvider
      value={{ client, identity: IDENTITIES.google, signIn: jest.fn() }}
    >
      {children}
    </AccountProvider>
  )
  const view = await renderHook(() => useOffersFirstLaunchSignIn(), { wrapper })
  return view.result.current
}

beforeEach(() => {
  remove(STORAGE_KEYS.firstLaunchOnboardingHandled)
  offered.mockReturnValue(true)
})

it("shows the line on a new installation where the account is offered", async () => {
  expect(await isShown()).toBe(true)
})

it.each([false, null])("does not when the offer is %p", async (answer) => {
  offered.mockReturnValue(answer)
  expect(await isShown()).toBe(false)
})

it("does not once signed in", async () => {
  expect(await isShown(STATES.upToDate)).toBe(false)
})

it("does not after the first journey, nor for the data of the old app", async () => {
  jest.mocked(isLegacyMigrationPending).mockReturnValueOnce(true)
  expect(await isShown()).toBe(false)
  markFirstLaunchOnboardingHandled()
  expect(await isShown()).toBe(false)
})
