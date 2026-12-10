import { fireEvent } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"
import { usePlatform } from "@/test-support/platform"

import * as fixture from "./list-cell.gallery"

describe.each(["ios", "android"] as const)(
  "list cell fixtures on %s",
  (platform) => {
    usePlatform(platform)

    it("edits grouped fields in one card", async () => {
      const view = await renderStory(fixture.GroupedForm)
      await fireEvent.changeText(
        view.getByTestId("gallery-list-cell-title-field"),
        "Standup",
      )
      expect(
        view.getByTestId("gallery-list-cell-title-field").props.value,
      ).toBe("Standup")
      expect(
        view.getByTestId("gallery-list-cell-title-separator", {
          includeHiddenElements: true,
        }),
      ).toBeTruthy()
      expect(
        view.queryByTestId("gallery-list-cell-notes-separator", {
          includeHiddenElements: true,
        }),
      ).toBeNull()
    })

    it("renders the long-string form", async () => {
      const view = await renderStory(fixture.LongStrings)
      expect(view.getByTestId("gallery-list-cell-section")).toBeOnTheScreen()
    })
  },
)
