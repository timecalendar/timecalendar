import type { NamedOffer } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import {
  Button,
  ErrorNotice,
  ListCell,
  ListSection,
  ThemedText,
} from "@/design"
import { useOffers } from "@/features/account/data/use-client-list"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import {
  formatEventDateRange,
  resolveLocale,
} from "@/features/calendar/data/format"
import { useDisplayZone } from "@/features/settings/prefs"
import { useUses24HourClock } from "@/hooks/use-uses-24-hour-clock"
import { Spacing } from "@/theme"

import { isSameItem, useOfferSentence, useRestore } from "./use-restore"

/**
 * Every text of the last 30 days, closed or not. All that was typed is written
 * out: a task whose event is gone cannot come back, only be read.
 */
export function OfferedTextsList({ device }: { device?: DeviceKind }) {
  const { t } = useTranslation()
  const offers = useOffers()
  const { problem, restore } = useRestore()
  const getSentence = useOfferSentence()
  const getTexts = useOfferedTexts()
  const deviceName = useDeviceName(device)
  if (!offers || offers.length === 0) return null
  return (
    <ListSection
      title={t("account.trouble.offers")}
      footer={t("account.trouble.offers.kept", { device: deviceName })}
      testID="account-offers"
    >
      {offers.map((offer) => (
        <ListCell
          key={`${offer.kind} ${offer.record}`}
          testID={`account-offer-${offer.record}`}
        >
          <View style={styles.offer}>
            <ThemedText>{getSentence(offer)}</ThemedText>
            {getTexts(offer).map(({ key, text }) => (
              <ThemedText key={key} type="callout" tone="secondary" selectable>
                {text}
              </ThemedText>
            ))}
            {problem && isSameItem(problem.offer, offer) ? (
              <ErrorNotice
                compact
                message={t(`account.trouble.offer.${problem.reason}`, {
                  name: offer.name,
                })}
                testID="account-offer-problem"
              />
            ) : null}
            <Button
              variant="text"
              size="small"
              label={t("account.trouble.offer.restore")}
              accessibilityLabel={t("account.trouble.offer.restoreName", {
                name: offer.name,
              })}
              onPress={() => void restore(offer)}
              style={styles.restore}
              testID={`account-offer-restore-${offer.record}`}
            />
          </View>
        </ListCell>
      ))}
    </ListSection>
  )
}

type Line = { readonly key: string; readonly text: string }

/** What the sentence does not say already: when, where, the notes, the tasks. */
function useOfferedTexts(): (offer: NamedOffer) => readonly Line[] {
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const uses24HourClock = useUses24HourClock()
  const locale = resolveLocale(i18n.language)

  const formatTime = (time: unknown) => {
    const { startsAt, endsAt } = (time ?? {}) as Record<string, unknown>
    const start = new Date(String(startsAt))
    const end = new Date(String(endsAt))
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return ""
    return formatEventDateRange(
      start,
      end,
      locale,
      false,
      zone,
      uses24HourClock,
    )
  }
  const toText = (value: unknown) => (typeof value === "string" ? value : "")

  return ({ fields, tasks }) =>
    [
      { key: "time", text: formatTime(fields["time"]) },
      { key: "location", text: toText(fields["location"]) },
      { key: "description", text: toText(fields["description"]) },
      ...tasks.map((task) => {
        const text = toText(task.fields["text"])
        return {
          key: task.record,
          text: text && t("account.trouble.offer.task", { text }),
        }
      }),
    ].filter(({ text }) => text.trim() !== "")
}

const styles = StyleSheet.create({
  offer: { gap: Spacing.one },
  restore: { alignSelf: "flex-start" },
})
