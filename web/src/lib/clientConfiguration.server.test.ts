import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"

const URL = "*/v1/client-configuration"
const off = { enabled: false, offered: false, minimumVersion: null }
const answerWith = (body: object, status = 200) =>
  server.use(http.get(URL, () => HttpResponse.json(body, { status })))
const switches = (repeat: object) => ({
  sync: off,
  signIn: off,
  newAccounts: off,
  repeat,
})
const OPEN = switches({ offered: true, minimumVersion: null })
const CLOSED = switches({ offered: false, minimumVersion: null })

describe("what our API lets the website offer", () => {
  let read: (typeof import("./clientConfiguration.server"))["readWebOffer"]
  // A server that has just started: it knows nothing yet.
  beforeEach(async () => {
    vi.resetModules()
    read = (await import("./clientConfiguration.server")).readWebOffer
  })
  const repeat = async () => (await read()).repeat

  it("offers to repeat an event when the switch is open", async () => {
    answerWith(OPEN)
    expect(await repeat()).toBe(true)
  })

  it.each<[name: string, answer: () => void]>([
    ["the switch is closed", () => answerWith(CLOSED)],
    ["our API fails", () => answerWith({}, 500)],
    [
      "it cannot be reached",
      () => server.use(http.get(URL, () => HttpResponse.error())),
    ],
    ["its answer is no configuration", () => answerWith([])],
    [
      "it does not know this switch yet",
      () => answerWith({ ...OPEN, repeat: undefined }),
    ],
  ])("offers nothing when %s", async (_, answer) => {
    answer()
    expect(await repeat()).toBe(false)
  })

  it("keeps the last answer while there is no new one", async () => {
    answerWith(OPEN)
    await repeat()
    answerWith({}, 500)
    expect(await repeat()).toBe(true)
    answerWith(CLOSED)
    expect(await repeat()).toBe(false)
  })
})
