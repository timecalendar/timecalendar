import { render, screen } from "@testing-library/react-native"
import { HeaderHeightContext } from "expo-router/react-navigation"
import { useContext } from "react"
import { Text } from "react-native"

import { usePlatform } from "@/test-support/platform"

import { GalleryStoryContent } from "./story-content"
import type { GalleryEntry } from "./types"

function Label({ text }: { text?: unknown }) {
  return <Text testID="label">{String(text ?? "none")}</Text>
}

const entry = (story: GalleryEntry["story"]): GalleryEntry => ({
  id: "label--story",
  metaId: "label",
  title: "gallery.title",
  name: "gallery.title",
  story,
  component: Label,
})

it("renders the meta component with the story args", async () => {
  await render(
    <GalleryStoryContent
      entry={entry({ name: "gallery.title", args: { text: "args" } })}
    />,
  )
  expect(screen.getByTestId("label")).toHaveTextContent("args")
})

it("passes empty args to render when the story declares none", async () => {
  await render(
    <GalleryStoryContent
      entry={entry({
        name: "gallery.title",
        render: (args) => <Label text={Object.keys(args).length} />,
      })}
    />,
  )
  expect(screen.getByTestId("label")).toHaveTextContent("0")
})

describe("on iOS", () => {
  usePlatform("ios")

  it("pads under the header once, on the theme canvas", async () => {
    function ReadHeader() {
      return (
        <Text testID="inner-header">
          {String(useContext(HeaderHeightContext))}
        </Text>
      )
    }
    await render(
      <HeaderHeightContext.Provider value={100}>
        <GalleryStoryContent
          entry={{
            ...entry({ name: "gallery.title" }),
            component: ReadHeader,
          }}
        />
      </HeaderHeightContext.Provider>,
    )
    expect(screen.getByTestId("gallery-story-canvas")).toHaveStyle({
      paddingTop: 100,
    })
    // The story sees no header, so a RootPage inside does not pad twice.
    expect(screen.getByTestId("inner-header")).toHaveTextContent("0")
  })
})
