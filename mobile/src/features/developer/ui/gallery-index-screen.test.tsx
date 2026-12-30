import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { router } from "expo-router"
import type { ReactNode } from "react"

import { availableGalleryEntries } from "@/design/gallery"
import { usePlatform } from "@/test-support/platform"
import { stackToolbarMock, typeInSearchBar } from "@/test-support/stack-toolbar"

import { loadFeatureGalleryEntries } from "./gallery-entries"
import { GalleryIndexScreen } from "./gallery-index-screen"

const mockScreenOptions = jest.fn()
jest.mock("expo-router", () => {
  const { Text: MockText } = jest.requireActual("react-native")
  return {
    router: { push: jest.fn() },
    Redirect: ({ href }: { href: string }) => (
      <MockText testID="redirect">{href}</MockText>
    ),
    Stack: {
      ...jest.requireActual("@/test-support/stack-toolbar").mockStack,
      Screen: ({ options }: { options: object }): ReactNode => {
        mockScreenOptions(options)
        return null
      },
    },
  }
})

jest.mock("@/features/environment", () => ({
  getBackendEnvironmentCapability: () => "preview",
}))

describe.each(["ios", "android"] as const)(
  "GalleryIndexScreen on %s",
  (platform) => {
    usePlatform(platform)

    it("lists every story available on the platform", async () => {
      await render(<GalleryIndexScreen />)
      expect(mockScreenOptions).toHaveBeenLastCalledWith({
        title: "Component gallery",
      })
      const expectedIds = [
        ...availableGalleryEntries(),
        ...loadFeatureGalleryEntries(),
      ].map((entry) => entry.id)
      const renderedIds = screen
        .getAllByTestId(/^gallery-story-/)
        .map((node) => String(node.props.testID).replace("gallery-story-", ""))
      expect(renderedIds).toEqual(expectedIds)
    })

    it("opens a story by id", async () => {
      await render(<GalleryIndexScreen />)
      await fireEvent.press(
        screen.getByTestId("gallery-story-native-list--switches"),
      )
      expect(router.push).toHaveBeenLastCalledWith({
        pathname: "/developer/gallery/[story]",
        params: { story: "native-list--switches" },
      })
    })
  },
)

describe("GalleryIndexScreen search", () => {
  usePlatform("ios")

  it("filters stories by component or story name, and says when none match", async () => {
    await render(<GalleryIndexScreen />)
    expect(stackToolbarMock.searchBar?.placeholder).toBe(
      "Search components and stories",
    )
    const all = screen.getAllByTestId(/^gallery-story-/).length

    await act(() => typeInSearchBar("status view"))
    const filtered = screen.getAllByTestId(/^gallery-story-/)
    expect(filtered.length).toBeGreaterThan(0)
    expect(filtered.length).toBeLessThan(all)
    for (const node of filtered) {
      expect(String(node.props.testID)).toMatch(/^gallery-story-status-view--/)
    }

    await act(() => typeInSearchBar("zzz no such story"))
    expect(screen.queryAllByTestId(/^gallery-story-/)).toHaveLength(0)
    expect(screen.getByTestId("gallery-no-results")).toBeOnTheScreen()

    await act(() => typeInSearchBar(""))
    expect(screen.getAllByTestId(/^gallery-story-/)).toHaveLength(all)
  })
})
