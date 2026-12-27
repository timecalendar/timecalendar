import { act, fireEvent, screen } from "@testing-library/react-native"
import { router, Stack } from "expo-router"
import { renderRouter } from "expo-router/testing-library"
import { Text } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"

import AppTabs from "@/components/app-tabs"
import { usePlatform } from "@/test-support/platform"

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
  event: () => <Text>event page</Text>,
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
    await act(async () => router.push("/event"))
    expect(screen).toHavePathname("/event")
    expect(openTab()).toBe("tab-calendar")
  })
})

describe("AppTabs on ios", () => {
  usePlatform("ios")

  it("keeps the system's own bar", async () => {
    await renderRouter(PLACES, { initialUrl: "/" })
    expect(screen.queryByTestId("floating-tab-bar")).toBeNull()
    expect(screen.queryByTestId("tab-home")).toBeNull()
  })
})
