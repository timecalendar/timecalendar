import { isAtLeast, isVersion } from "./versions"

describe("versions", () => {
  it.each([
    ["4.0.0", "4.0.0", true],
    ["4.0.1", "4.0.0", true],
    ["4.0.0", "4.0.1", false],
    ["4.10.0", "4.9.0", true],
    ["10.0.0", "9.9.9", true],
    ["3.9.9", "4.0.0", false],
    ["4.1", "4.1.0", true],
    ["4.1.0", "4.1", true],
    ["4.1", "4.1.1", false],
    ["unknown", "4.0.0", false],
    ["", "4.0.0", false],
    ["4.0.0-beta", "3.0.0", false],
    ["4.0.0", "nonsense", false],
  ])("%s is at least %s: %s", (version, minimum, expected) => {
    expect(isAtLeast(version, minimum)).toBe(expected)
  })

  it.each(["4", "v4.0.0", "4.0.0.0", "4.0.x", " 4.0.0", "4.0.0 ", "-1.0", ""])(
    "does not read %j",
    (version) => expect(isVersion(version)).toBe(false),
  )
})
