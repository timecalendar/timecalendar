import { BlurTargetView } from "expo-blur"
import { type ReactNode, use, useMemo, useRef, useState } from "react"
import { StyleSheet, View } from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"

import {
  FLOATING_TAB_BAR_HEIGHT,
  type FloatingTab,
  FloatingTabBar,
} from "@/components/chrome/floating-tab-bar"
import { FloatingTabBarContext } from "@/components/chrome/floating-tab-bar-context"
import { Spacing } from "@/theme"

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }
/** Above the gesture bar, and above the edge of a screen that has none. */
const LIFT = 10

function createReselection() {
  const listeners = new Set<(key: string) => void>()
  return {
    subscribe: (listener: (key: string) => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    emit: (key: string) => {
      for (const listener of listeners) listener(key)
    },
  }
}

/**
 * Draws Android's floating tab bar over the tab pages. The pages run under it to
 * the bottom of the screen, and the bar counts as the bottom safe area for
 * everything in them: a list ends, a button and a banner float above it.
 */
export function FloatingTabsHost({
  tabs,
  activeIndex,
  onSelect,
  children,
}: {
  tabs: readonly FloatingTab[]
  activeIndex: number
  onSelect: (index: number) => void
  children: ReactNode
}) {
  const insets = use(SafeAreaInsetsContext) ?? NO_INSETS
  const pages = useRef<View>(null)
  const [reselection] = useState(createReselection)
  const bottom = Math.max(insets.bottom + LIFT, Spacing.three)
  const cover = bottom + FLOATING_TAB_BAR_HEIGHT
  const context = useMemo(
    () => ({ cover, onReselect: reselection.subscribe }),
    [cover, reselection],
  )
  const pageInsets = useMemo(
    () => ({ ...insets, bottom: cover }),
    [cover, insets],
  )
  return (
    <View style={styles.fill}>
      <BlurTargetView ref={pages} style={styles.fill}>
        <FloatingTabBarContext value={context}>
          <SafeAreaInsetsContext value={pageInsets}>
            {children}
          </SafeAreaInsetsContext>
        </FloatingTabBarContext>
      </BlurTargetView>
      <FloatingTabBar
        tabs={tabs}
        activeIndex={activeIndex}
        onSelect={(index) => {
          const chosen = tabs[index]
          if (index === activeIndex && chosen) reselection.emit(chosen.key)
          onSelect(index)
        }}
        blurTarget={pages}
        bottom={bottom}
      />
    </View>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
