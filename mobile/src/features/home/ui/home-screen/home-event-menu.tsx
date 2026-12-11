import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import {
  FullWidthMenuView,
  type MenuComponentRef,
  MenuView,
} from "@/components/chrome"
import { haptics } from "@/design"
import { type CalendarEvent } from "@/features/calendar/data"

export type HomeEventCommands = {
  open: (event: CalendarEvent) => void
  edit: (event: CalendarEvent) => void
  share: (event: CalendarEvent) => void
  hide: (event: CalendarEvent) => void
}

type CommandId = keyof HomeEventCommands

function isCommandId(id: string): id is CommandId {
  return id === "open" || id === "edit" || id === "share" || id === "hide"
}

// The Android trigger of a tile's menu: there is no native long-press trigger
// around a pressable child there, so the tile's own `onLongPress` lazily mounts
// and opens the anchored M3 dropdown through the ref, with a selection tick,
// and unmounts it on close (matching AgendaList — avoids mounting a Jetpack
// Compose Host + DropdownMenuPopup + uncached MaterialColors lookup per row).
// iOS needs none: its SwiftUI context menu owns the long press (lift preview +
// system haptic), so the handler is undefined and the tile keeps only its tap.
export function useHomeEventMenuTrigger(): {
  menuRef: RefObject<MenuComponentRef | null>
  onLongPress: (() => void) | undefined
  androidMenuMounted: boolean
  closeAndroidMenu: () => void
} {
  const menuRef = useRef<MenuComponentRef>(null)
  const [androidMenuMounted, setAndroidMenuMounted] = useState(false)
  const showMenuOnMount = useRef(false)

  useEffect(() => {
    if (!androidMenuMounted || !showMenuOnMount.current) return
    showMenuOnMount.current = false
    menuRef.current?.show()
  }, [androidMenuMounted])

  const onLongPress =
    Platform.OS === "ios"
      ? undefined
      : () => {
          haptics.selection()
          if (androidMenuMounted) {
            menuRef.current?.show()
            return
          }
          showMenuOnMount.current = true
          setAndroidMenuMounted(true)
        }
  const closeAndroidMenu = () => setAndroidMenuMounted(false)

  return { menuRef, onLongPress, androidMenuMounted, closeAndroidMenu }
}

// A Home event tile's long-press actions menu: Open details, then Edit for a
// personal event or Hide this occurrence for a synced one, plus Share — the
// event details commands one gesture away.
export function HomeEventMenu({
  event,
  commands,
  menuRef,
  androidMenuMounted = true,
  onCloseAndroidMenu,
  style,
  testID,
  children,
}: {
  event: CalendarEvent
  commands: HomeEventCommands
  menuRef: RefObject<MenuComponentRef | null>
  androidMenuMounted?: boolean
  onCloseAndroidMenu?: () => void
  style?: StyleProp<ViewStyle>
  testID?: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const personal = event.identity.source === "personal"

  const actions = [
    {
      id: "open",
      title: t("home.event.menu.open"),
      image: "info.circle" as const,
    },
    personal
      ? {
          id: "edit",
          title: t("home.event.menu.edit"),
          image: "pencil" as const,
        }
      : null,
    {
      id: "share",
      title: t("home.event.menu.share"),
      image: "square.and.arrow.up" as const,
    },
    personal
      ? null
      : {
          id: "hide",
          title: t("home.event.menu.hide"),
          image: "eye.slash" as const,
          attributes: { destructive: true },
        },
  ].filter((action) => action !== null)

  const onPressAction = ({
    nativeEvent,
  }: {
    nativeEvent: { event: string }
  }) => {
    onCloseAndroidMenu?.()
    if (isCommandId(nativeEvent.event)) commands[nativeEvent.event](event)
  }

  if (Platform.OS === "ios") {
    // The iOS context menu hosts the row as its own layout root, where it
    // would shrink to its shortest text (a time column and a clipped ring):
    // FullWidthMenuView gives it the lane's width.
    return (
      <FullWidthMenuView
        ref={menuRef}
        {...(testID === undefined ? {} : { testID })}
        shouldOpenOnLongPress
        actions={actions}
        onPressAction={onPressAction}
        {...(style === undefined ? {} : { style })}
      >
        {children}
      </FullWidthMenuView>
    )
  }

  // Android's MenuView wraps its child in Host(matchContents), which
  // shrink-wraps the row to its text. The row renders full width instead, and
  // the M3 dropdown mounts lazily beside it only while long-pressed.
  return (
    <View testID={testID} style={style}>
      {children}
      {androidMenuMounted && (
        <View pointerEvents="box-none" style={styles.androidMenuAnchor}>
          <MenuView
            ref={menuRef}
            shouldOpenOnLongPress
            actions={actions}
            {...(onCloseAndroidMenu === undefined
              ? {}
              : { onCloseMenu: onCloseAndroidMenu })}
            onPressAction={onPressAction}
          >
            <View pointerEvents="none" style={styles.androidMenuAnchorBox} />
          </MenuView>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  androidMenuAnchor: { position: "absolute", top: 0, start: 0 },
  androidMenuAnchorBox: { width: 1, height: 1 },
})
