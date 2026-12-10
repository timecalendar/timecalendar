import { readFixture } from "./fixtures"
import withIosCocoaPodsUuidCache from "./with-ios-cocoapods-uuid-cache"

const { transformPodfile } = withIosCocoaPodsUuidCache
const template = readFixture("Podfile")

describe("withIosCocoaPodsUuidCache", () => {
  it("re-seeds the UUID allocator first thing in post_install", () => {
    const next = transformPodfile(template)

    expect(next).toMatch(
      /post_install do \|installer\|\n {4}# timecalendar: repair cached CocoaPods UUID allocation/,
    )
    expect(next).toContain("pods_project.generate_available_uuid_list(1_000)")
    // The template's own post_install body still follows.
    expect(next).toContain("react_native_post_install(")
  })

  it("is idempotent", () => {
    const once = transformPodfile(template)
    expect(transformPodfile(once)).toBe(once)
  })

  it("fails clearly when post_install is missing", () => {
    expect(() =>
      transformPodfile(template.replace("post_install do |installer|", "")),
    ).toThrow(
      /withIosCocoaPodsUuidCache: could not find `post_install do \|installer\|` in ios\/Podfile/,
    )
  })
})
