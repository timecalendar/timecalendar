import { render } from "@testing-library/react-native"

import { usePlatform } from "@/test-support/platform"

import { KeyboardAwareScrollView } from "./keyboard-aware-scroll-view"

// The scroller of the library is a native one: its fault only shows on an iPhone. The
// mode is what keeps it away, and nothing else on the page would tell that it changed.
describe.each([
  ["ios" as const, "layout"],
  ["android" as const, "insets"],
])("KeyboardAwareScrollView on %s", (platform, mode) => {
  usePlatform(platform)

  it(`makes room for the keyboard in the ${mode} mode`, async () => {
    const view = await render(<KeyboardAwareScrollView testID="page" />)
    expect(view.getByTestId("page")).toHaveProp("mode", mode)
  })
})
