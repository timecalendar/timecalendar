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
import { Spacing } from "@/theme"

import { useOfferedTexts } from "./use-offered-texts"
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

const styles = StyleSheet.create({
  offer: { gap: Spacing.one },
  restore: { alignSelf: "flex-start" },
})
