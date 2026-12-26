const add = jest.fn<void, [string, number, Record<string, string>]>()
jest.mock("config/observability/meter", () => ({
  __esModule: true,
  default: {
    createCounter: (name: string) => ({
      add: (value: number, labels: Record<string, string>) =>
        add(name, value, labels),
    }),
  },
}))

import { ImportFailureReason } from "modules/import-failure/import-failure.model"
import {
  recordCorrection,
  recordImport,
} from "modules/import-failure/import-metrics"

describe("recordImport", () => {
  beforeEach(() => add.mockClear())

  it("counts a failure by its reason", () => {
    recordImport(ImportFailureReason.CutLink, "web")
    expect(add.mock.calls).toEqual([
      [
        "calendar_import_total",
        1,
        { outcome: "cut_link", platform: "web", after_failure: "false" },
      ],
    ])
  })

  it("counts a success after a failure by the reason of the failure", () => {
    recordImport("success", "ios", "ade_page_new")
    expect(add).toHaveBeenCalledWith("calendar_import_recovered_total", 1, {
      reason: "ade_page_new",
      platform: "ios",
    })
  })

  it("counts a corrected link by rule", () => {
    recordCorrection(["scheme", "token_end"], true)
    expect(add.mock.calls).toEqual(
      ["scheme", "token_end"].map((rule) => [
        "calendar_link_corrected_total",
        1,
        { rule, outcome: "success" },
      ]),
    )
  })

  it("does not take a missing reason for a failure", () => {
    recordImport("success", "ios", null)
    expect(add.mock.calls).toEqual([
      [
        "calendar_import_total",
        1,
        { outcome: "success", platform: "ios", after_failure: "false" },
      ],
    ])
  })

  it("keeps the labels bounded when a caller invents a reason", () => {
    recordImport("success", "ios", "https://edt.example.fr/private")
    expect(JSON.stringify(add.mock.calls)).not.toContain("private")
  })
})
