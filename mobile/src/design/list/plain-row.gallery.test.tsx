import { renderStory } from "@/test-support/gallery"
import { usePlatform } from "@/test-support/platform"

import * as fixture from "./plain-row.gallery"

describe("plain row fixture", () => {
  usePlatform("android")

  it("gives the icon column the height of the first line, unread", async () => {
    const view = await renderStory(fixture.Page)
    expect(view.getByTestId("gallery-plain-row-place")).toHaveStyle({
      paddingVertical: 16,
    })
    expect(view.getByTestId("gallery-plain-row-people")).toHaveStyle({
      paddingVertical: 12,
    })
    expect(view.queryByText(" ")).toBeNull()
    expect(view.getByText("Gymnasium")).toBeOnTheScreen()
  })
})
