import {
  Button as FilledButton,
  Row,
  Text as MaterialText,
  TextButton,
} from "@expo/ui/jetpack-compose"
import { testID } from "@expo/ui/jetpack-compose/modifiers"
import type {
  NativeStackHeaderItem,
  NativeStackNavigationOptions,
} from "expo-router"
import { Platform } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import { composeSemantics } from "@/components/chrome/compose-semantics"
import { AndroidHeaderIconButton } from "@/components/chrome/header-icon-button"
import type { NativeIcon } from "@/components/chrome/native-icons"
import { joinRowName } from "@/design/list/row-name"
import { useTheme } from "@/theme"

type HeaderActionBase = {
  accessibilityLabel: string
  accessibilityHint?: string | undefined
  testID: string
  onPress: () => void
  disabled?: boolean | undefined
  platform?: "ios" | "android" | undefined
  // The screen's confirm action (Save, Done): the iOS 26 prominent bar item
  // and the Android filled button, both on the AA brand fill `primaryStrong`.
  prominent?: boolean | undefined
  // Android: a label in the brand color. It is for an action that takes what a page
  // holds without closing the form behind it, where a filled button would say "done".
  accented?: boolean | undefined
}

export type HeaderAction =
  | (HeaderActionBase & { icon: NativeIcon; label?: never })
  | (HeaderActionBase & { label: string; icon?: never })

export type HeaderActionOptions = Pick<
  NativeStackNavigationOptions,
  | "headerLeft"
  | "headerRight"
  | "unstable_headerLeftItems"
  | "unstable_headerRightItems"
>

type HeaderActionSides = {
  left?: readonly HeaderAction[] | undefined
  right?: readonly HeaderAction[] | undefined
}

// setOptions merges, so a declared side left empty is cleared with an explicit
// undefined (the navigation types omit it, hence `cleared`), while an
// undeclared side stays absent and never overwrites a slot the screen sets.
const cleared = undefined as never

export function useHeaderActions(
  sides: HeaderActionSides,
): HeaderActionOptions {
  const theme = useTheme()
  const declared = (side: keyof HeaderActionSides) => {
    if (!(side in sides)) return null
    return (sides[side] ?? []).filter(onThisPlatform)
  }
  const left = declared("left")
  const right = declared("right")

  if (Platform.OS === "ios") {
    const barItems = (items: HeaderAction[]) =>
      items.length > 0
        ? () =>
            items.map((item) =>
              barButtonItem(
                item,
                item.prominent ? theme.primaryStrong : theme.text,
              ),
            )
        : cleared
    return {
      ...(left && { unstable_headerLeftItems: barItems(left) }),
      ...(right && { unstable_headerRightItems: barItems(right) }),
    }
  }

  const bar = (items: HeaderAction[], side: keyof HeaderActionSides) =>
    items.length > 0
      ? function HeaderActions() {
          return (
            <HeaderActionBar
              items={items}
              onEndMargin={side === "right" && items.at(-1)?.icon !== undefined}
              contentColor={theme.text}
              accentColor={theme.actionText}
              prominentColors={{
                containerColor: theme.primaryStrong,
                contentColor: theme.onPrimary,
              }}
            />
          )
        }
      : cleared
  return {
    ...(left && { headerLeft: bar(left, "left") }),
    ...(right && { headerRight: bar(right, "right") }),
  }
}

function onThisPlatform(item: HeaderAction) {
  return item.platform === undefined || item.platform === Platform.OS
}

function barButtonItem(
  item: HeaderAction,
  tintColor: string,
): NativeStackHeaderItem {
  return {
    type: "button",
    label: item.label ?? item.accessibilityLabel,
    ...(item.icon && {
      icon: { type: "sfSymbol" as const, name: item.icon.ios },
    }),
    tintColor,
    ...(item.prominent && { variant: "prominent" as const }),
    accessibilityLabel: item.accessibilityLabel,
    ...(item.accessibilityHint && {
      accessibilityHint: item.accessibilityHint,
    }),
    identifier: item.testID,
    disabled: item.disabled === true,
    onPress: item.onPress,
  }
}

function spokenName(item: HeaderAction) {
  return joinRowName([item.accessibilityLabel, item.accessibilityHint])
}

function HeaderActionBar({
  items,
  onEndMargin,
  contentColor,
  accentColor,
  prominentColors,
}: {
  items: HeaderAction[]
  onEndMargin: boolean
  contentColor: string
  accentColor: string
  prominentColors: { containerColor: string; contentColor: string }
}) {
  return (
    <SeededComposeHost matchContents>
      <Row verticalAlignment="center">
        {items.map((item) => {
          if (item.icon) {
            return (
              <AndroidHeaderIconButton
                key={item.testID}
                symbol={item.icon.android}
                accessibilityLabel={spokenName(item)}
                onPress={item.onPress}
                disabled={item.disabled}
                onEndMargin={onEndMargin}
                testID={item.testID}
              />
            )
          }
          const shared = {
            enabled: item.disabled !== true,
            onClick: item.onPress,
            colors: {
              contentColor: item.accented ? accentColor : contentColor,
            },
            modifiers: [testID(item.testID)],
          }
          const label = (
            // The description sits on the label: clearAndSetSemantics on
            // the button itself would also clear its click action.
            <MaterialText
              maxLines={1}
              overflow="ellipsis"
              style={{ typography: "labelLarge" }}
              modifiers={[
                composeSemantics({ contentDescription: spokenName(item) }),
              ]}
            >
              {item.label}
            </MaterialText>
          )
          if (item.prominent) {
            return (
              <FilledButton
                key={item.testID}
                {...shared}
                colors={prominentColors}
              >
                {label}
              </FilledButton>
            )
          }
          return (
            <TextButton key={item.testID} {...shared}>
              {label}
            </TextButton>
          )
        })}
      </Row>
    </SeededComposeHost>
  )
}
