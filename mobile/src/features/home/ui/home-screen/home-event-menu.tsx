import { type ReactNode, type RefObject, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Platform, type StyleProp, type ViewStyle } from "react-native"

import { type MenuComponentRef, MenuView } from "@/components/chrome"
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
// around a pressable child there, so the tile's own `onLongPress` opens the
// anchored M3 dropdown through the ref, with a selection tick. iOS needs none:
// its SwiftUI context menu owns the long press (lift preview + system haptic),
// so the handler is undefined and the tile keeps only its tap.
export function useHomeEventMenuTrigger(): {
  menuRef: RefObject<MenuComponentRef | null>
  onLongPress: (() => void) | undefined
} {
  const menuRef = useRef<MenuComponentRef>(null)
  const onLongPress =
    Platform.OS === "ios"
      ? undefined
      : () => {
          haptics.selection()
          menuRef.current?.show()
        }
  return { menuRef, onLongPress }
}

// A Home event tile's long-press actions menu: Open details, then Edit for a
// personal event or Hide this occurrence for a synced one, plus Share — the
// event details commands one gesture away.
export function HomeEventMenu({
  event,
  commands,
  menuRef,
  style,
  children,
}: {
  event: CalendarEvent
  commands: HomeEventCommands
  menuRef: RefObject<MenuComponentRef | null>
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

  return (
    <MenuView
      ref={menuRef}
      shouldOpenOnLongPress
      actions={actions}
      onPressAction={({ nativeEvent }) => {
        if (isCommandId(nativeEvent.event)) commands[nativeEvent.event](event)
      }}
      style={style}
    >
      {children}
    </MenuView>
  )
}
