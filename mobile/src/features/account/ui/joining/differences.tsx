import type { FieldDifference, Json } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { FlatList, StyleSheet, View } from "react-native"

import {
  ColorDot,
  headerScrollProps,
  ListCell,
  ListSection,
  pageContentInsets,
  RootPage,
  ThemedText,
} from "@/design"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { resolveLocale } from "@/features/calendar/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { PageRhythm, Spacing } from "@/theme"

import {
  getFieldName,
  getValueText,
  hasWords,
  type ValueFormat,
} from "./difference-value"

const ID = "joining-differences"

type Item = {
  readonly key: string
  readonly name: string | null
  readonly fields: readonly FieldDifference[]
}

function groupByItem(differences: readonly FieldDifference[]): Item[] {
  const items = new Map<string, Item>()
  for (const difference of differences) {
    const { kind, record, name } = difference
    const key = `${kind}:${record}`
    const before = items.get(key)?.fields ?? []
    // All that has no words is said once.
    const isSaid =
      !hasWords(difference.field) && before.some((one) => !hasWords(one.field))
    const fields = isSaid ? before : [...before, difference]
    items.set(key, { key, name: items.get(key)?.name ?? name, fields })
  }
  return [...items.values()]
}

/** Both values of each field that differed, the one of the account kept. */
export function JoiningDifferences({
  differences,
  device,
}: {
  differences: readonly FieldDifference[]
  device: DeviceKind
}) {
  const { t, i18n } = useTranslation()
  const format: ValueFormat = {
    t,
    locale: resolveLocale(i18n.language),
    zone: useDisplayZone(),
    uses24HourClock: useUses24HourClock(),
  }
  const onDevice = t("account.joining.onDevice", {
    device: useDeviceName(device),
  })
  return (
    <RootPage surface="grouped" lane="readable" scrollsUnderHeader testID={ID}>
      {({ laneStyle }) => (
        <FlatList
          {...headerScrollProps(true)}
          data={groupByItem(differences)}
          keyExtractor={({ key }) => key}
          contentContainerStyle={[laneStyle, pageContentInsets()]}
          ListHeaderComponent={
            <ThemedText tone="secondary" style={styles.intro}>
              {t("account.joining.compareIntro")}
            </ThemedText>
          }
          renderItem={({ item }) => (
            <ListSection title={item.name ?? t("account.joining.dateOfEvent")}>
              {item.fields.map((difference) => (
                <ListCell
                  key={difference.field}
                  testID={`${ID}-${difference.field}`}
                >
                  <View style={styles.field}>
                    <ThemedText type="headline">
                      {getFieldName(difference.field, t)}
                    </ThemedText>
                    {hasWords(difference.field) ? (
                      <>
                        <Value
                          side={onDevice}
                          value={difference.onDevice}
                          difference={difference}
                          format={format}
                        />
                        <Value
                          side={t("account.joining.inAccount")}
                          value={difference.inAccount}
                          difference={difference}
                          format={format}
                        />
                      </>
                    ) : (
                      <ThemedText>
                        {t("account.joining.value.other")}
                      </ThemedText>
                    )}
                  </View>
                </ListCell>
              ))}
            </ListSection>
          )}
        />
      )}
    </RootPage>
  )
}

function Value({
  side,
  value,
  difference,
  format,
}: {
  side: string
  value: Json
  difference: FieldDifference
  format: ValueFormat
}) {
  const color =
    difference.field === "color" && typeof value === "string" ? value : null
  return (
    <View style={styles.value}>
      {color === null ? null : <ColorDot color={color} />}
      <ThemedText style={styles.text}>
        {`${side} ${getValueText(difference, value, format)}`}
      </ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { marginBottom: PageRhythm.sectionGap },
  field: { gap: Spacing.one },
  value: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  text: { flexShrink: 1 },
})
