import {
  FilterChip as MaterialFilterChip,
  Icon as MaterialIcon,
  Row,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import {
  horizontalScroll,
  padding,
  testID as composeTestID,
} from "@expo/ui/jetpack-compose/modifiers"
import { FlatList, Platform, Pressable, StyleSheet, View } from "react-native"

import { SeededComposeHost } from "@/components/chrome/compose-host"
import { materialSymbolSource } from "@/components/chrome/native-icons"
import { Icon } from "@/design/icon/icon"
import { ThemedText } from "@/design/text/themed-text"
import {
  IconSize,
  MinTouchTarget,
  Radii,
  Spacing,
  StateOpacity,
  useTheme,
} from "@/theme"

export type FilterChipItem = {
  label: string
  selected: boolean
  testID: string
  onPress: () => void
  accessibilityHint?: string | undefined
}

export type FilterChipRowProps = {
  chips: readonly FilterChipItem[]
  /** The group's spoken name ("Filters"). */
  accessibilityLabel: string
  /** Leading/trailing inset so the first chip aligns with the content lane. */
  contentInset: number
  testID: string
}

// A horizontally scrolling row of single-tap filter toggles above a result
// list. Android renders Material 3 `FilterChip`s (Compose, seeded rose
// palette, the checkmark leading icon and Role.Checkbox semantics come from
// the platform). iOS has no system chip control: it draws the capsule toggles
// Mail and Photos put under their search field, on the brand wash when
// selected, as toggle buttons (VoiceOver reads the on/off value).
export function FilterChipRow(props: FilterChipRowProps) {
  return Platform.OS === "android" ? (
    <MaterialChipRow {...props} />
  ) : (
    <CapsuleChipRow {...props} />
  )
}

function MaterialChipRow({ chips, contentInset, testID }: FilterChipRowProps) {
  return (
    <SeededComposeHost
      matchContents={{ vertical: true }}
      style={styles.androidHost}
    >
      <Row
        horizontalArrangement={{ spacedBy: Spacing.two }}
        verticalAlignment="center"
        modifiers={[
          horizontalScroll(),
          padding(contentInset, 0, contentInset, 0),
          composeTestID(testID),
        ]}
      >
        {chips.map((chip) => (
          <MaterialFilterChip
            key={chip.testID}
            selected={chip.selected}
            onClick={chip.onPress}
            modifiers={[composeTestID(chip.testID)]}
          >
            <MaterialFilterChip.Label>
              <MaterialText maxLines={1} style={{ typography: "labelLarge" }}>
                {chip.label}
              </MaterialText>
            </MaterialFilterChip.Label>
            {chip.selected ? (
              <MaterialFilterChip.LeadingIcon>
                <MaterialIcon
                  source={materialSymbolSource("check")}
                  size={18}
                />
              </MaterialFilterChip.LeadingIcon>
            ) : null}
          </MaterialFilterChip>
        ))}
      </Row>
    </SeededComposeHost>
  )
}

function CapsuleChipRow({
  chips,
  accessibilityLabel,
  contentInset,
  testID,
}: FilterChipRowProps) {
  return (
    <FlatList
      horizontal
      data={chips}
      keyExtractor={(chip) => chip.testID}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      contentContainerStyle={[
        styles.iosContent,
        { paddingHorizontal: contentInset },
      ]}
      renderItem={({ item }) => <CapsuleChip chip={item} />}
    />
  )
}

function CapsuleChip({ chip }: { chip: FilterChipItem }) {
  const theme = useTheme()
  return (
    <Pressable
      testID={chip.testID}
      accessibilityRole="togglebutton"
      accessibilityState={{ checked: chip.selected }}
      accessibilityHint={chip.accessibilityHint}
      onPress={chip.onPress}
      style={styles.iosTarget}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.iosCapsule,
            {
              backgroundColor: chip.selected
                ? theme.primarySoft
                : theme.backgroundElement,
            },
            pressed ? { opacity: StateOpacity.pressed } : null,
          ]}
        >
          {chip.selected ? (
            <Icon
              ios="checkmark"
              size={IconSize.small}
              iosWeight="semibold"
              color={theme.onPrimarySoft}
              scaling="text"
            />
          ) : null}
          <ThemedText
            type="label"
            numberOfLines={1}
            themeColor={chip.selected ? "onPrimarySoft" : "text"}
          >
            {chip.label}
          </ThemedText>
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  androidHost: { alignSelf: "stretch" },
  iosContent: { gap: Spacing.two },
  iosTarget: { minHeight: MinTouchTarget, justifyContent: "center" },
  iosCapsule: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingHorizontal: Spacing.twoHalf,
    paddingVertical: Spacing.one + Spacing.half,
    borderRadius: Radii.pill,
  },
})
