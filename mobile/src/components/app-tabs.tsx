import type { ImageSource } from "expo-image"
import { useNavigationContainerRef, useRouter, useSegments } from "expo-router"
import { StackActions } from "expo-router/react-navigation"
import { type ReactNode, useState } from "react"
import { useTranslation } from "react-i18next"
import { Platform } from "react-native"

import { FloatingTabsHost, NativeTabs } from "@/components/chrome"

const TABS = [
  {
    key: "home",
    segment: "(home)",
    href: "/",
    label: "home.tab.label",
    icon: {
      outline: require("@/assets/icons/tab-bar/home.png") as ImageSource,
      filled: require("@/assets/icons/tab-bar/home_filled.png") as ImageSource,
    },
  },
  {
    key: "calendar",
    segment: "calendar",
    href: "/calendar",
    label: "calendar.tab.label",
    icon: {
      outline:
        require("@/assets/icons/tab-bar/calendar_month.png") as ImageSource,
      filled:
        require("@/assets/icons/tab-bar/calendar_month_filled.png") as ImageSource,
    },
  },
  {
    key: "settings",
    segment: "settings",
    href: "/settings",
    label: "settingsHub.tab.label",
    icon: {
      outline: require("@/assets/icons/tab-bar/settings.png") as ImageSource,
      filled:
        require("@/assets/icons/tab-bar/settings_filled.png") as ImageSource,
    },
  },
] as const

type NestedState = {
  type?: string | undefined
  key?: string | undefined
  index?: number | undefined
  routes: readonly { state?: NestedState | undefined }[]
}

/** The open tab. A page pushed over the tabs leaves it as it was. */
function useOpenTab(): number {
  const segments: readonly string[] = useSegments()
  const [open, setOpen] = useState(0)
  const current =
    segments[0] === "(tabs)"
      ? TABS.findIndex((tab) => tab.segment === segments[1])
      : -1
  if (current === -1 || current === open) return open
  setOpen(current)
  return current
}

/** Back to the first page of the open tab, which a notification can cover. */
function popOpenTab(navigation: ReturnType<typeof useNavigationContainerRef>) {
  let state: NestedState | undefined = navigation.getRootState()
  let isInTab = false
  while (state) {
    if (isInTab && state.type === "stack") {
      if (state.key && state.routes.length > 1)
        navigation.dispatch({ ...StackActions.popToTop(), target: state.key })
      return
    }
    isInTab ||= state.type === "tab"
    state = state.routes[state.index ?? 0]?.state
  }
}

function AndroidTabs({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const router = useRouter()
  const navigation = useNavigationContainerRef()
  const openTab = useOpenTab()
  return (
    <FloatingTabsHost
      tabs={TABS.map(({ key, label, icon }) => ({
        key,
        label: t(label),
        icon,
        testID: `tab-${key}`,
      }))}
      activeIndex={openTab}
      onSelect={(index) => {
        const tab = TABS[index]
        if (index === openTab) popOpenTab(navigation)
        else if (tab) router.navigate(tab.href)
      }}
    >
      {children}
    </FloatingTabsHost>
  )
}

// iOS keeps its own bar, which floats and is made of glass. Android's own bar is
// an opaque band: it is hidden there, its pages run to the bottom of the screen
// and a floating bar is drawn over them.
export default function AppTabs() {
  const { t } = useTranslation()
  const isAndroid = Platform.OS === "android"
  const barProps = isAndroid ? { hidden: true } : {}
  const pageProps = isAndroid ? { disableAutomaticContentInsets: true } : {}

  const tabs = (
    <NativeTabs {...barProps}>
      <NativeTabs.Trigger name="(home)" {...pageProps}>
        <NativeTabs.Trigger.Label>
          {t("home.tab.label")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house" md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="calendar" disableScrollToTop {...pageProps}>
        <NativeTabs.Trigger.Label>
          {t("calendar.tab.label")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings" {...pageProps}>
        <NativeTabs.Trigger.Label>
          {t("settingsHub.tab.label")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  )

  return isAndroid ? <AndroidTabs>{tabs}</AndroidTabs> : tabs
}
