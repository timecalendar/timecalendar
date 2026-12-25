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
import { type CalendarEvent, eventKey } from "@/features/calendar/data"
import { isReadOnly } from "@/features/personal-events/data"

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
// around a pressable child there, so the tile's own `onLongPress` opens the
// anchored M3 dropdown through the ref, with a selection tick. Each native menu
// holds a Compose view of its own, so it mounts at the first long press, and stays
// for its closing animation and the next one. iOS needs none: its SwiftUI context
// menu owns the long press (lift preview + system haptic), so the handler is
// undefined and the tile keeps only its tap.
export function useHomeEventMenuTrigger(): {
  menuRef: RefObject<MenuComponentRef | null>
  androidMenuMounted: boolean
  onLongPress: (() => void) | undefined
} {
  const menuRef = useRef<MenuComponentRef>(null)
  const [androidMenuMounted, setAndroidMenuMounted] = useState(false)
  const showOnMount = useRef(false)
  useEffect(() => {
    if (!androidMenuMounted || !showOnMount.current) return
    showOnMount.current = false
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
          showOnMount.current = true
          setAndroidMenuMounted(true)
        }
  return { menuRef, androidMenuMounted, onLongPress }
}

// A Home event tile's long-press actions menu: Open details, then Edit for a
// personal event or Hide this occurrence for a synced one, plus Share — the
// event details commands one gesture away.
export function HomeEventMenu({
  event,
  commands,
  menuRef,
  androidMenuMounted,
  style,
  children,
}: {
  event: CalendarEvent
  commands: HomeEventCommands
  menuRef: RefObject<MenuComponentRef | null>
  androidMenuMounted: boolean
  style?: StyleProp<ViewStyle>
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
    personal && !isReadOnly(event)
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
    if (isCommandId(nativeEvent.event)) commands[nativeEvent.event](event)
  }

  if (Platform.OS === "ios") {
    // The iOS context menu hosts the row as its own layout root, where it
    // would shrink to its shortest text (a time column and a clipped ring):
    // FullWidthMenuView gives it the lane's width.
    return (
      <FullWidthMenuView
        ref={menuRef}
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
  // the M3 dropdown hangs off a 1pt anchor at its leading edge; the row's own
  // onLongPress opens it through the ref.
  return (
    <View style={style}>
      {children}
      {androidMenuMounted && (
        <View pointerEvents="box-none" style={styles.androidMenuAnchor}>
          <MenuView
            ref={menuRef}
            testID={`home-event-menu-${eventKey(event.identity)}`}
            shouldOpenOnLongPress
            actions={actions}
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
