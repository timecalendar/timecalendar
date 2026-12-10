import {
  Column,
  RNHostView as ComposeRNHostView,
  Text as MaterialText,
  useMaterialColors,
} from "@expo/ui/jetpack-compose"
import {
  fillMaxWidth,
  padding,
  testID as composeTestID,
} from "@expo/ui/jetpack-compose/modifiers"
import {
  HStack,
  RNHostView as SwiftRNHostView,
  Section as SwiftSection,
  Spacer,
  Text as SwiftText,
  VStack,
} from "@expo/ui/swift-ui"
import {
  accessibilityAddTraits,
  accessibilityIdentifier,
  accessibilityLabel,
  background,
  font,
  foregroundStyle,
  frame,
  listRowBackground,
  listRowInsets,
  multilineTextAlignment,
  padding as swiftPadding,
  shapes,
} from "@expo/ui/swift-ui/modifiers"
import {
  Image,
  type ImageSourcePropType,
  Platform,
  StyleSheet,
} from "react-native"

import { composeSemantics } from "@/components/chrome/compose-semantics"
import { ListGeometry, Spacing, useTheme } from "@/theme"

// The marketing header that opens an inset-grouped list (About): the app icon,
// the app name as a heading, a tagline, an optional detail and a version pill.
//
//   iOS      A clear, inset-free Section holding a centered SwiftUI VStack.
//            Every line is a SwiftUI Text on a Dynamic Type text style
//            (title / body / subheadline / footnote), so it scales with the
//            user's text size and reads with the system fonts.
//   Android  A centered Compose Column of Material 3 typography
//            (headlineSmall / bodyLarge / bodyMedium / labelLarge).
//
// Only the icon stays a React Native view in a host: the app icon is a bundled
// bitmap, and SwiftUI's Image reads only SF Symbols, catalog assets or a local
// file URI (a Metro-served asset in development is none of those).

const APP_ICON = require("@/assets/images/icon.png") as ImageSourcePropType

const ICON_SIZE = ListGeometry.headerIcon
const MAX_TEXT_WIDTH = 560

type NativeListHeaderProps = {
  title: string
  tagline: string
  detail?: string | undefined
  caption?: string | undefined
  testID: string
  captionTestID?: string | undefined
}

function AppIcon() {
  const theme = useTheme()
  return (
    <Image
      source={APP_ICON}
      accessible={false}
      style={[
        styles.icon,
        Platform.OS === "ios" ? styles.iosIcon : styles.androidIcon,
        { borderColor: theme.separator },
      ]}
    />
  )
}

function SwiftListHeader({
  title,
  tagline,
  detail,
  caption,
  testID,
  captionTestID,
}: NativeListHeaderProps) {
  const theme = useTheme()
  const centered = multilineTextAlignment("center")
  return (
    <SwiftSection>
      <HStack
        modifiers={[
          listRowBackground("clear"),
          listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 }),
        ]}
      >
        <Spacer />
        <VStack
          spacing={Spacing.two}
          modifiers={[
            frame({ maxWidth: MAX_TEXT_WIDTH }),
            swiftPadding({ vertical: Spacing.two }),
          ]}
        >
          <SwiftRNHostView matchContents>
            <AppIcon />
          </SwiftRNHostView>
          <SwiftText
            modifiers={[
              accessibilityIdentifier(testID),
              accessibilityAddTraits(["isHeader"]),
              font({ textStyle: "title", weight: "bold" }),
              foregroundStyle(theme.text),
              centered,
            ]}
          >
            {title}
          </SwiftText>
          <SwiftText
            modifiers={[
              font({ textStyle: "body" }),
              foregroundStyle(theme.text),
              centered,
            ]}
          >
            {tagline}
          </SwiftText>
          {detail ? (
            <SwiftText
              modifiers={[
                font({ textStyle: "subheadline" }),
                foregroundStyle(theme.textSecondary),
                centered,
              ]}
            >
              {detail}
            </SwiftText>
          ) : null}
          {caption ? (
            <SwiftText
              modifiers={[
                ...(captionTestID
                  ? [accessibilityIdentifier(captionTestID)]
                  : []),
                accessibilityLabel(caption),
                font({ textStyle: "footnote", weight: "semibold" }),
                foregroundStyle(theme.onPrimarySoft),
                swiftPadding({
                  horizontal: Spacing.three,
                  vertical: Spacing.one,
                }),
                background(theme.primarySoft, shapes.capsule()),
              ]}
            >
              {caption}
            </SwiftText>
          ) : null}
        </VStack>
        <Spacer />
      </HStack>
    </SwiftSection>
  )
}

function ComposeListHeader({
  title,
  tagline,
  detail,
  caption,
  testID,
  captionTestID,
}: NativeListHeaderProps) {
  const palette = useMaterialColors()
  const center = { textAlign: "center" } as const
  return (
    <Column
      horizontalAlignment="center"
      verticalArrangement={{ spacedBy: Spacing.two }}
      modifiers={[
        fillMaxWidth(),
        padding(
          ListGeometry.android.listInset,
          Spacing.three,
          ListGeometry.android.listInset,
          Spacing.two,
        ),
      ]}
    >
      <ComposeRNHostView matchContents>
        <AppIcon />
      </ComposeRNHostView>
      <MaterialText
        color={palette.onSurface}
        style={{ typography: "headlineSmall", ...center }}
        modifiers={[
          composeTestID(testID),
          composeSemantics({ contentDescription: title, heading: true }),
        ]}
      >
        {title}
      </MaterialText>
      <MaterialText
        color={palette.onSurface}
        style={{ typography: "bodyLarge", ...center }}
      >
        {tagline}
      </MaterialText>
      {detail ? (
        <MaterialText
          color={palette.onSurfaceVariant}
          style={{ typography: "bodyMedium", ...center }}
        >
          {detail}
        </MaterialText>
      ) : null}
      {caption ? (
        <MaterialText
          color={palette.primary}
          style={{ typography: "labelLarge", ...center }}
          modifiers={captionTestID ? [composeTestID(captionTestID)] : []}
        >
          {caption}
        </MaterialText>
      ) : null}
    </Column>
  )
}

export function NativeListHeader(props: NativeListHeaderProps) {
  return Platform.OS === "ios" ? (
    <SwiftListHeader {...props} />
  ) : (
    <ComposeListHeader {...props} />
  )
}

const styles = StyleSheet.create({
  icon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderWidth: StyleSheet.hairlineWidth,
  },
  iosIcon: {
    borderRadius: ListGeometry.ios.headerIconRadius,
    borderCurve: "continuous",
  },
  androidIcon: {
    borderRadius: ICON_SIZE / 2,
  },
})
