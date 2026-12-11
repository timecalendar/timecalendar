import { act, render } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import { MigrationReportRuntime } from "./report-runtime"

const mockDeliver = jest.fn(async (): Promise<boolean> => false)
jest.mock("@/features/legacy-migration/data/runtime", () => ({
  deliverMigrationReports: () => mockDeliver(),
}))

it("retries after connected foreground/timer opportunities and tears down independently", async () => {
  jest.useFakeTimers()
  let listener: (state: AppStateStatus) => void = () => {}
  const remove = jest.fn()
  const subscription = jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_event, callback) => {
      listener = callback
      return { remove }
    })
  mockDeliver.mockClear()
  const view = await render(<MigrationReportRuntime />)
  expect(mockDeliver).toHaveBeenCalledTimes(1)
  await act(async () => {
    listener("background")
    listener("active")
    jest.advanceTimersByTime(60_000)
  })
  expect(mockDeliver).toHaveBeenCalledTimes(3)
  mockDeliver.mockRejectedValueOnce(new Error("offline"))
  await act(async () => {
    listener("background")
    listener("active")
  })
  await view.unmount()
  expect(remove).toHaveBeenCalledTimes(1)
  const attempts = mockDeliver.mock.calls.length
  await act(async () => {
    jest.advanceTimersByTime(120_000)
  })
  expect(mockDeliver).toHaveBeenCalledTimes(attempts)
  subscription.mockRestore()
  jest.useRealTimers()
})

it("stops the minute timer once the outbox is idle and restarts it on a foreground with work", async () => {
  jest.useFakeTimers()
  let listener: (state: AppStateStatus) => void = () => {}
  const subscription = jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_event, callback) => {
      listener = callback
      return { remove: jest.fn() }
    })
  mockDeliver.mockReset()
  mockDeliver.mockResolvedValue(true)
  const view = await render(<MigrationReportRuntime />)
  expect(mockDeliver).toHaveBeenCalledTimes(1)
  await act(async () => {
    jest.advanceTimersByTime(180_000)
  })
  expect(mockDeliver).toHaveBeenCalledTimes(1)

  mockDeliver.mockResolvedValueOnce(false)
  await act(async () => {
    listener("background")
    listener("active")
  })
  expect(mockDeliver).toHaveBeenCalledTimes(2)
  await act(async () => {
    jest.advanceTimersByTime(60_000)
  })
  expect(mockDeliver).toHaveBeenCalledTimes(3)
  await act(async () => {
    jest.advanceTimersByTime(120_000)
  })
  expect(mockDeliver).toHaveBeenCalledTimes(3)

  await view.unmount()
  subscription.mockRestore()
  mockDeliver.mockReset()
  mockDeliver.mockResolvedValue(false)
  jest.useRealTimers()
})
