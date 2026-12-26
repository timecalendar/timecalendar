import { act, renderHook } from "@testing-library/react-native"
import type { BarcodeScanningResult } from "expo-camera"

import { ApiError } from "@/api/mutator"
import type {
  AddOutcome,
  CalendarImportFields,
} from "@/features/calendar-sources/data"

import {
  type QrImportController,
  useQrImportController,
} from "./use-qr-import-controller"

/** What the server answers for a link that gives no calendar. */
const answer = (reason: string) =>
  new ApiError(422, {
    importFailure: { reason, software: null, linkPage: null },
  })

function scan(data: string): BarcodeScanningResult {
  return { data, type: "qr" } as BarcodeScanningResult
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, reject, resolve }
}

const ADDED: AddOutcome = { outcome: "added", calendarId: "srv-id" }
const addCalendarFromUrl = jest.fn<Promise<AddOutcome>, [string, unknown]>()
const complete = jest.fn()
const openMethodChooser = jest.fn()
const repair = jest.fn()
const recordError = jest.fn()

type ScanningController = Extract<QrImportController, { phase: "scanning" }>
const scanningHasNoRetry: "retry" extends keyof ScanningController
  ? never
  : true = true

beforeEach(() => {
  jest.clearAllMocks()
})

function renderController(
  fields: CalendarImportFields = { name: "L3", schoolId: "school-1" },
) {
  return renderHook<
    QrImportController,
    { currentFields: CalendarImportFields }
  >(
    ({ currentFields }) =>
      useQrImportController({
        fields: currentFields,
        addCalendarFromUrl,
        complete,
        openMethodChooser,
        recordError,
        repair,
      }),
    { initialProps: { currentFields: fields } },
  )
}

describe("useQrImportController", () => {
  it("captures one normalized attempt and completes exactly once", async () => {
    expect(scanningHasNoRetry).toBe(true)
    const invocation = deferred<AddOutcome>()
    addCalendarFromUrl.mockReturnValueOnce(invocation.promise)
    const { result } = await renderController()

    await act(async () => {
      result.current.handleBarcode(scan("webcal://example.com/cal.ics"))
      result.current.handleBarcode(scan("https://other.example/ignored.ics"))
    })

    expect(result.current).toMatchObject({
      phase: "importing",
      attempt: {
        url: "https://example.com/cal.ics",
        fields: { name: "L3", schoolId: "school-1" },
      },
    })
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(1)

    await act(async () => invocation.resolve(ADDED))

    expect(result.current.phase).toBe("completed")
    expect(complete).toHaveBeenCalledTimes(1)
    result.current.handleBarcode(scan("https://other.example/late.ics"))
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(1)
  })

  it("re-arms immediately after invalid input without recording", async () => {
    addCalendarFromUrl.mockResolvedValueOnce(ADDED)
    const { result } = await renderController()

    await act(async () => {
      result.current.handleBarcode(scan("BEGIN:VCARD"))
    })
    expect(result.current).toMatchObject({
      phase: "scanning",
      refusal: "notACalendar",
      invalidScans: 1,
    })
    await act(async () => {
      result.current.handleBarcode(scan("BEGIN:VCARD"))
    })
    expect(result.current).toMatchObject({ invalidScans: 2 })
    expect(addCalendarFromUrl).not.toHaveBeenCalled()
    expect(recordError).not.toHaveBeenCalled()

    await act(async () => {
      result.current.handleBarcode(scan("https://example.com/valid.ics"))
    })
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(1)
  })

  it("hands a link without a calendar to the repair step, and waits for its return", async () => {
    addCalendarFromUrl.mockRejectedValue(answer("ade_page_new"))
    const { result } = await renderController()
    const page = scan("https://example.com/portal/")
    await act(async () => result.current.handleBarcode(page))

    expect(repair).toHaveBeenCalledTimes(1)
    expect(repair).toHaveBeenCalledWith(
      "https://example.com/portal/",
      expect.objectContaining({ reason: "ade_page_new" }),
    )
    expect(recordError).not.toHaveBeenCalled()

    // The camera still sees the code while the next step slides in.
    await act(async () => result.current.handleBarcode(page))
    expect(repair).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ phase: "scanning", refusal: null })

    // Back on the scanner, the same code would only fail again.
    await act(async () => {
      result.current.resume()
      result.current.handleBarcode(page)
    })
    expect(result.current).toMatchObject({ refusal: "sameCode" })
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(1)

    await act(async () =>
      result.current.handleBarcode(scan("https://example.com/other.ics")),
    )
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(2)
  })

  it("knows every code that gave no calendar, not only the last one", async () => {
    addCalendarFromUrl.mockRejectedValue(answer("ade_page_new"))
    const { result } = await renderController()
    const codes = ["one", "two"].map((name) =>
      scan(`https://example.com/${name}/`),
    )
    for (const code of [...codes, ...codes])
      await act(async () => {
        result.current.resume()
        result.current.handleBarcode(code)
      })
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(2)
    expect(repair).toHaveBeenCalledTimes(2)
    expect(result.current).toMatchObject({ refusal: "sameCode" })
  })

  it("leaves another try of a slow school to the next step", async () => {
    addCalendarFromUrl.mockRejectedValueOnce(answer("school_not_answering"))
    const { result } = await renderController()
    const code = scan("https://example.com/cal.ics")
    await act(async () => result.current.handleBarcode(code))
    await act(async () => {
      result.current.resume()
      result.current.handleBarcode(code)
    })
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ refusal: "sameCode" })
  })

  it("never sends a login code, and only says once what it is", async () => {
    const { result } = await renderController()
    const code = scan("moodlemobile://https://example.com?qrlogin=invented")
    await act(async () => result.current.handleBarcode(code))

    expect(addCalendarFromUrl).not.toHaveBeenCalled()
    expect(repair).toHaveBeenCalledWith(
      "",
      expect.objectContaining({ reason: "login_code" }),
    )
    await act(async () => {
      result.current.resume()
      result.current.handleBarcode(code)
    })
    expect(repair).toHaveBeenCalledTimes(1)
    expect(result.current).toMatchObject({ refusal: "sameCode" })
  })

  it("records every failed invocation and excludes rapid retry and scan inputs", async () => {
    const initial = deferred<AddOutcome>()
    const retry = deferred<AddOutcome>()
    addCalendarFromUrl
      .mockReturnValueOnce(initial.promise)
      .mockReturnValueOnce(retry.promise)
    const { result } = await renderController()

    await act(async () => {
      result.current.handleBarcode(scan("https://example.com/cal.ics"))
      initial.reject(new Error("initial"))
    })
    expect(result.current.phase).toBe("failed")
    expect(recordError).toHaveBeenCalledTimes(1)

    if (result.current.phase !== "failed") throw new Error("expected failure")
    const failedController = result.current
    await act(async () => {
      failedController.retry()
      failedController.retry()
      failedController.changeMethod()
      failedController.handleBarcode(scan("https://other.example/ignored.ics"))
    })
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(2)
    expect(openMethodChooser).not.toHaveBeenCalled()

    await act(async () => retry.reject(new Error("retry")))
    expect(result.current.phase).toBe("failed")
    expect(recordError).toHaveBeenCalledTimes(2)
    expect(complete).not.toHaveBeenCalled()
  })

  it("retries captured fields and abandons the attempt once when changing method", async () => {
    addCalendarFromUrl
      .mockRejectedValueOnce(new Error("initial"))
      .mockRejectedValueOnce(new Error("retry"))
    const { result, rerender } = await renderController()
    await act(async () => {
      result.current.handleBarcode(scan("webcal://example.com/original.ics"))
    })
    await rerender({ currentFields: { name: "Changed", schoolId: "school-2" } })
    if (result.current.phase !== "failed") throw new Error("expected failure")
    const initialFailure = result.current
    await act(async () => initialFailure.retry())
    expect(addCalendarFromUrl).toHaveBeenLastCalledWith(
      "https://example.com/original.ics",
      { name: "L3", schoolId: "school-1" },
    )
    if (result.current.phase !== "failed") throw new Error("expected failure")
    const finalFailure = result.current
    await act(async () => {
      finalFailure.changeMethod()
      finalFailure.changeMethod()
      finalFailure.retry()
      finalFailure.handleBarcode(scan("https://other.example/ignored.ics"))
    })
    expect(openMethodChooser).toHaveBeenCalledTimes(1)
    expect(addCalendarFromUrl).toHaveBeenCalledTimes(2)
    expect(complete).not.toHaveBeenCalled()
  })

  it.each(["resolve", "reject"] as const)(
    "makes a late %s inert after disposal",
    async (settlement) => {
      const invocation = deferred<AddOutcome>()
      addCalendarFromUrl.mockReturnValueOnce(invocation.promise)
      const consoleError = jest.spyOn(console, "error").mockImplementation()
      try {
        const { result, unmount } = await renderController()
        await act(async () => {
          result.current.handleBarcode(scan("https://example.com/cal.ics"))
        })
        await unmount()

        await act(async () => {
          if (settlement === "resolve") invocation.resolve(ADDED)
          else invocation.reject(new Error("late"))
        })

        expect(complete).not.toHaveBeenCalled()
        expect(openMethodChooser).not.toHaveBeenCalled()
        expect(recordError).not.toHaveBeenCalled()
        expect(consoleError).not.toHaveBeenCalled()
      } finally {
        consoleError.mockRestore()
      }
    },
  )
})
