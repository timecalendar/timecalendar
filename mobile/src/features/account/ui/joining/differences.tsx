import type { FieldDifference } from "@timecalendar/client-core/sync"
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
  getDateValue,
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

/**
 * Two rules can read the same: they then say, as for the series that an event comes from,
 * that dates can differ.
 */
const sayRule = (difference: FieldDifference, format: ValueFormat) => {
  const { field, onDevice, inAccount } = difference
  const isSame =
    field === "repeat" &&
    getValueText(field, onDevice, format) ===
      getValueText(field, inAccount, format)
  return isSame ? { ...difference, field: "partOf" } : difference
}

/** All that has no words is said once. */
const toLine = (field: string) =>
  field === "partOf" || hasWords(field) ? field : null

function groupByItem(
  all: readonly FieldDifference[],
  format: ValueFormat,
): Item[] {
  const differences = all.map((one) => sayRule(one, format))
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
    const line = toLine(field)
    const isSaid = before.some((one) => toLine(one.field) === line)
    const fields = isSaid ? before : [...before, difference]
    items.set(key, { key, name: items.get(key)?.name ?? name, fields })
  }
  return [...items.values()]
}

/** Both values of each field that differs. `intro` says which one stays. */
export function JoiningDifferences({
  intro,
  differences,
  device,
}: {
  intro: string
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
          data={groupByItem(differences, format)}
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
                      {getFieldName(difference, format)}
                    </ThemedText>
                    {getSentence(difference.field, t) === null ? (
                      <>
                        <Value
                          side={onDevice}
                          of="onDevice"
                          difference={difference}
                          format={format}
                        />
                        <Value
                          side={t("account.joining.inAccount")}
                          of="inAccount"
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
  of,
  difference,
  format,
}: {
  side: string
  of: "onDevice" | "inAccount"
  difference: FieldDifference
  format: ValueFormat
}) {
  const { field, date, [of]: value } = difference
  const color = field === "color" && typeof value === "string" ? value : null
  const text = date
    ? getDateValue(date, of, format.t)
    : getValueText(field, value, format)
  return (
    <View style={styles.value}>
      {color === null ? null : <ColorDot color={color} />}
      <ThemedText style={styles.text}>{`${side} ${text}`}</ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  intro: { marginBottom: PageRhythm.sectionGap },
  field: { gap: Spacing.one },
  value: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  text: { flexShrink: 1 },
})
