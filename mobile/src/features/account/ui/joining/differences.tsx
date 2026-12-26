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
import type { MarkedDay } from "@/features/personal-events/data"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { PageRhythm, Spacing } from "@/theme"

import {
  getFieldName,
  getSentence,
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
  const toKey = ({ kind, record }: FieldDifference) => `${kind}:${record}`
  const repeating = new Set(
    differences.flatMap((one) => (one.field === "repeat" ? [toKey(one)] : [])),
  )
  for (const difference of differences) {
    const { field, name } = difference
    const key = toKey(difference)
    // Nobody can read a series by its id. The line of the rule already says it.
    if (field === "partOf" && repeating.has(key)) continue
    const before = items.get(key)?.fields ?? []
    // All that has no words is said once.
    const isSaid =
      !hasWords(field) && before.some((one) => !hasWords(one.field))
    const fields = isSaid ? before : [...before, difference]
    items.set(key, { key, name: items.get(key)?.name ?? name, fields })
  }
  return [...items.values()]
}

/** Both values of each field that differs. `intro` says which one stays. */
export function JoiningDifferences({
  intro,
  differences,
  markedDays,
  device,
}: {
  intro: string
  differences: readonly FieldDifference[]
  /** By the record of a mark. */
  markedDays: ReadonlyMap<string, MarkedDay>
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
              {intro}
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
                      {getFieldName(
                        difference,
                        markedDays.get(difference.record),
                        format,
                      )}
                    </ThemedText>
                    {getSentence(difference.field, t) === null ? (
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
                        {getSentence(difference.field, t)}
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
