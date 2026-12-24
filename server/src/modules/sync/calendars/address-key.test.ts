import {
  addressKeyOf,
  type CalendarSource,
} from "modules/sync/calendars/address-key"

const ACCOUNT = "0d52a1f3-0000-4000-8000-000000000001"
const SOURCE: CalendarSource = {
  url: "https://ade.example.test/ics?resources=12&weeks=4",
  schoolId: "ffff0001-0000-4000-8000-000000000001",
  customData: null,
}

const keyWith = (changed: Partial<CalendarSource>, account = ACCOUNT) =>
  addressKeyOf(account, { ...SOURCE, ...changed })

const withSettings = (customData: unknown) => keyWith({ customData })

describe("the key of a calendar in an account", () => {
  it.each([
    ["  https://ade.example.test/ics?resources=12&weeks=4\n"],
    ["webcal://ade.example.test/ics?resources=12&weeks=4"],
    ["WEBCAL://ade.example.test/ics?resources=12&weeks=4"],
    ["https://ADE.Example.test:443/ics?resources=12&weeks=4"],
    ["https://ade.example.test/ics?resources=12&weeks=4#today"],
  ])("is the same for %j", (url) => {
    expect(keyWith({ url })).toBe(keyWith({}))
  })

  it.each([
    ["another parameter", { url: "https://ade.example.test/ics?resources=13" }],
    [
      "another case in the path",
      { url: "https://ade.example.test/ICS?resources=12&weeks=4" },
    ],
    ["http", { url: "http://ade.example.test/ics?resources=12&weeks=4" }],
    ["another school", { schoolId: "ffff0002-0000-4000-8000-000000000002" }],
    ["no school", { schoolId: null }],
    [
      "import settings",
      { customData: { auth: { username: "a", password: "b" } } },
    ],
  ])("is another one with %s", (_name, changed) => {
    expect(keyWith(changed)).not.toBe(keyWith({}))
  })

  it("is another one in another account", () => {
    expect(keyWith({}, "0d52a1f3-0000-4000-8000-000000000002")).not.toBe(
      keyWith({}),
    )
  })

  it("compares the import settings, not the order they are stored in", () => {
    const key = withSettings({ auth: { username: "a", password: "b" } })
    expect(withSettings({ auth: { password: "b", username: "a" } })).toBe(key)
    expect(withSettings({ auth: { password: "c", username: "a" } })).not.toBe(
      key,
    )
  })

  it("accepts an address that is no URL, and repeats nothing of it", () => {
    const key = keyWith({ url: "l3-info" })
    expect(key).toBe(keyWith({ url: " l3-info " }))
    expect(key).toMatch(/^[\da-f]{64}$/)
  })
})
