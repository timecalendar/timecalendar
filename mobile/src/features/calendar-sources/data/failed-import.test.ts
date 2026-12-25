import type { ImportFailure } from "@timecalendar/client-core/import-recovery"

import { ApiError } from "@/api/mutator"

import { failureOf, nextFailedImport } from "./failed-import"

const failure = (reason: ImportFailure["reason"]): ImportFailure => ({
  reason,
  software: null,
  linkPage: null,
})

describe("failureOf", () => {
  it("reads the reason of the server", () => {
    const body = { message: "x", importFailure: { reason: "cut_link" } }
    expect(failureOf(new ApiError(422, body))).toEqual(failure("cut_link"))
  })

  it("leaves the other problems to the usual message", () => {
    expect(failureOf(new ApiError(500, { message: "x" }))).toBeNull()
    expect(failureOf(new TypeError("Network request failed"))).toBeNull()
  })
})

describe("nextFailedImport", () => {
  it("keeps the first reason and counts the tries", () => {
    const first = nextFailedImport(null, "a", failure("cut_link"))
    expect(first).toMatchObject({ failedBefore: 0, repeats: 0 })
    const second = nextFailedImport(first, "b", failure("cut_link"))
    expect(second).toMatchObject({ url: "b", failedBefore: 1, repeats: 1 })
    expect(nextFailedImport(second, "c", failure("empty"))).toMatchObject({
      firstFailure: "cut_link",
      failedBefore: 2,
      repeats: 0,
    })
  })

  it("never keeps a login code", () => {
    expect(nextFailedImport(null, "secret", failure("login_code")).url).toBe("")
  })
})
