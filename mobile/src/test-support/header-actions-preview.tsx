import type { NativeStackHeaderItemMenu } from "expo-router"
import { useState } from "react"
import { Pressable, Text, View } from "react-native"

import {
  headerBarItems,
  headerMenuItems,
  headerMenuLeaves,
  type HeaderOptions,
  type HeaderSide,
} from "@/test-support/header-actions"

const SIDES: readonly HeaderSide[] = ["left", "right"]

// Stands in for the native header in feature tests: iOS bar items become
// pressables keyed by their identifier, a bar menu opens its actions as
// `menuitem`s (closing on a pick, like UIKit), Android slots render as
// returned.
export function HeaderActionsPreview({
  options,
}: {
  options: HeaderOptions | undefined
}) {
  return (
    <>
      {SIDES.flatMap((side) =>
        headerBarItems(options, side).map((item) => (
          <Pressable
            key={`${side}-${item.identifier}`}
            testID={item.identifier}
            accessibilityRole="button"
            accessibilityLabel={item.accessibilityLabel}
            accessibilityHint={item.accessibilityHint}
            accessibilityState={{ disabled: item.disabled === true }}
            disabled={item.disabled}
            onPress={item.onPress}
          >
            <View>
              <Text>{item.label}</Text>
            </View>
          </Pressable>
        )),
      )}
      {SIDES.flatMap((side) =>
        headerMenuItems(options, side).map((item) => (
          <HeaderMenuPreview
            key={`${side}-menu-${item.identifier}`}
            item={item}
          />
        )),
      )}
      {options?.headerLeft?.({})}
      {options?.headerRight?.({})}
    </>
  )
}

function HeaderMenuPreview({ item }: { item: NativeStackHeaderItemMenu }) {
  const [open, setOpen] = useState(false)
  return (
    <View>
      <Pressable
        testID={item.identifier}
        accessibilityRole="button"
        accessibilityLabel={item.accessibilityLabel}
        accessibilityHint={item.accessibilityHint}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
      >
        <View>
          <Text>{item.label}</Text>
        </View>
      </Pressable>
      {open
        ? headerMenuLeaves(item).map((action) => (
            <Pressable
              key={action.label}
              accessibilityRole="menuitem"
              accessibilityLabel={action.label}
              accessibilityState={{
                disabled: action.disabled === true,
                selected: action.state === "on",
              }}
              disabled={action.disabled}
              onPress={() => {
                setOpen(false)
                action.onPress()
              }}
            >
              <View>
                <Text>{action.label}</Text>
              </View>
            </Pressable>
          ))
        : null}
    </View>
  )
}
