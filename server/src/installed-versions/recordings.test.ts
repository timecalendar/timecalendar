import { refuseToRecordAgain } from "installed-versions/recordings"

describe("recording a version", () => {
  it.each([undefined, "", "0", "false", "no"])(
    "keeps the recordings it has when RECORD_AGAIN is %j",
    (recordAgain) => {
      expect(() => refuseToRecordAgain("phone-4.0.0", recordAgain)).toThrow(
        "phone-4.0.0 already has recordings",
      )
    },
  )

  it.each(["1", "true"])("replaces them when RECORD_AGAIN is %j", (yes) => {
    expect(() => refuseToRecordAgain("phone-4.0.0", yes)).not.toThrow()
  })

  it("accepts a new version", () => {
    expect(() => refuseToRecordAgain("phone-0.0.0")).not.toThrow()
  })
})
