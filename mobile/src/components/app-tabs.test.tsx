import { act, fireEvent, screen } from "@testing-library/react-native"
import { router, Stack } from "expo-router"
import { renderRouter } from "expo-router/testing-library"
import { Text } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import AppTabs from "@/components/app-tabs"
import { usePlatform } from "@/test-support/platform"
import { Colors } from "@/theme"

const PLACES = {
  _layout: () => (
    <GestureHandlerRootView>
      <Stack />
    </GestureHandlerRootView>
  ),
  "(tabs)/_layout": AppTabs,
  "(tabs)/(home)/_layout": Stack,
  "(tabs)/(home)/index": () => <Text>home page</Text>,
  "(tabs)/calendar/_layout": Stack,
  "(tabs)/calendar/index": () => <Text>calendar page</Text>,
  "(tabs)/settings/_layout": Stack,
  "(tabs)/settings/index": () => <Text>settings page</Text>,
  about: () => <Text>about page</Text>,
}

const openTab = () =>
  screen.getByRole("tab", { selected: true, includeHiddenElements: true }).props
    .testID as string

describe("AppTabs on android", () => {
  usePlatform("android")

  it("opens the page of the tab that is chosen", async () => {
    await renderRouter(PLACES, { initialUrl: "/" })
    expect(openTab()).toBe("tab-home")
    await fireEvent(screen.getByTestId("tab-settings"), "click")
    expect(screen).toHavePathname("/settings")
    expect(openTab()).toBe("tab-settings")
  })

  it("follows a link, and stays put under a page pushed over the tabs", async () => {
    await renderRouter(PLACES, { initialUrl: "/" })
    await act(async () => router.navigate("/calendar"))
    expect(openTab()).toBe("tab-calendar")
    await act(async () => router.push("/about"))
    expect(screen).toHavePathname("/about")
    expect(openTab()).toBe("tab-calendar")
  })

  it("goes back to the first page of a tab that is chosen again", async () => {
    await renderRouter(PLACES, { initialUrl: "/" })
    await fireEvent(screen.getByTestId("tab-calendar"), "click")
    // A notification does this while Calendar is open.
    await act(async () => router.push("/calendar"))
    const pages = () =>
      screen.getAllByText("calendar page", { includeHiddenElements: true })
    expect(pages()).toHaveLength(2)
    await fireEvent(screen.getByTestId("tab-calendar"), "click")
    expect(pages()).toHaveLength(1)
    // With one page, nothing under the tabs may go.
    await fireEvent(screen.getByTestId("tab-calendar"), "click")
    expect(screen).toHavePathname("/calendar")
  })
})

describe("AppTabs on ios", () => {
  usePlatform("ios")

  it("keeps the system's own bar, tinted and nothing more", async () => {
    await renderRouter(PLACES, { initialUrl: "/" })
    const [bar] = screen.container.queryAll(
      (node) => "navStateRequest" in node.props,
    )
    expect(bar?.props).toMatchObject({ tabBarTintColor: Colors.light.primary })
    expect(bar?.props.tabBarHidden).toBeUndefined()
  })
})
