import { recordError, setCrashlyticsAttributes } from "@/firebase"

import { recordExportGuideInvariant } from "./telemetry"

jest.mock("@/firebase", () => ({
  recordError: jest.fn(),
  setCrashlyticsAttributes: jest.fn(() => Promise.resolve()),
}))

describe("export-guide telemetry", () => {
  it("records only static invariant categories in Crashlytics", () => {
    recordExportGuideInvariant("invalid_page")
    expect(setCrashlyticsAttributes).toHaveBeenCalledWith({
      export_guide_invariant: "invalid_page",
    })
    expect(recordError).toHaveBeenCalledWith(
      new Error("export-guide invariant: invalid_page"),
    )
  })
})
