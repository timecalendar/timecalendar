import { recordUnknownError } from "@/firebase"

import { reportFailure } from "./failures"

jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

it("reports a failure once per kind until the app starts again", () => {
  reportFailure("widgets")
  reportFailure("widgets")
  reportFailure("deadline")

  expect(jest.mocked(recordUnknownError).mock.calls).toEqual([
    [new Error("Failed: widgets"), "background-refresh"],
    [new Error("Failed: deadline"), "background-refresh"],
  ])
})
