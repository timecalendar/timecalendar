import { fireEvent } from "@testing-library/react-native"

import { renderStory } from "@/test-support/gallery"

import * as fixture from "./undo-banner.gallery"

it.each([
  ["Floating", fixture.Floating],
  ["Inline", fixture.Inline],
  ["Danger", fixture.Danger],
  ["LongStrings", fixture.LongStrings],
])("undoes from the %s banner and shows it again", async (_name, story) => {
  const view = await renderStory(story)
  await fireEvent.press(view.getByTestId("gallery-undo-banner-action"))
  expect(view.getByTestId("gallery-undo-banner-count")).toHaveTextContent(
    "Undone 1 time",
  )
  expect(view.queryByTestId("gallery-undo-banner")).toBeNull()
  await fireEvent.press(view.getByTestId("gallery-undo-banner-show"))
  expect(view.getByTestId("gallery-undo-banner")).toBeOnTheScreen()
})
