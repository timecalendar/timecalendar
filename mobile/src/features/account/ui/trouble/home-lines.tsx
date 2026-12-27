import type { NamedOffer } from "@timecalendar/client-core/sync"
import { router } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"

import { Button, ThemedText } from "@/design"
import { useAccount } from "@/features/account/data"
import { useOffers } from "@/features/account/data/use-client-list"
import { closeDeleted } from "@/features/account/ui/shared/close-deleted"
import { MinTouchTarget, Spacing, StateOpacity, useTheme } from "@/theme"

import { useOfferedTexts } from "./use-offered-texts"
import { isSameItem, useOfferSentence, useRestore } from "./use-restore"

const openAccount = () => router.push("/account")

/** What Home says about the account: two lines at most, and most often none. */
export function useHomeAccountLines() {
  const { state, client } = useAccount()
  const offers = useOffers()
  const { problem, restore, close } = useRestore()
  const [answered, setAnswered] = useState<NamedOffer | null>(null)
  // Meanwhile another device may have brought the text back.
  const told =
    problem && offers?.some((one) => isSameItem(one, problem.offer))
      ? problem
      : null
  // The student has to do something. A problem on our side is not one.
  const isPaused =
    state.status === "sessionEnded" || state.status === "updateRequired"
  const isDeleted = state.status === "accountDeleted"
  const offer = told?.offer ?? offers?.find(({ closed }) => !closed) ?? null
  // A restore of the server can leave two texts of one event. Their sentence is the same,
  // and after an answer about the first, the second would look like the first again.
  const isTwin = (one: NamedOffer | null) =>
    one !== null &&
    offer !== null &&
    !isSameItem(one, offer) &&
    one.name === offer.name
  const isOneOfSeveral =
    isTwin(answered) || !!offers?.some((one) => !one.closed && isTwin(one))
  const answer = (action: typeof restore) => (one: NamedOffer) => {
    setAnswered(one)
    return action(one)
  }
  return {
    isEmpty: !isPaused && !isDeleted && offer === null,
    isPaused,
    /** From another device. Said until the student closes it. */
    isDeleted,
    closeDeleted: () => closeDeleted(client),
    offer,
    isOneOfSeveral,
    problem: told?.reason ?? null,
    restore: answer(restore),
    close: answer(close),
  }
}

type Lines = ReturnType<typeof useHomeAccountLines>

export function HomeAccountLines({
  lines,
  updatedText,
  style,
}: {
  lines: Lines
  /** "Updated 08:12", when Home knows it. */
  updatedText: string | undefined
  style?: StyleProp<ViewStyle>
}) {
  if (lines.isEmpty) return null
  return (
    <View style={style}>
      {lines.isPaused ? <SyncPausedLine updatedText={updatedText} /> : null}
      {lines.isDeleted ? <DeletedLine close={lines.closeDeleted} /> : null}
      {lines.offer ? <OfferLine {...lines} offer={lines.offer} /> : null}
    </View>
  )
}

function SyncPausedLine({ updatedText }: { updatedText: string | undefined }) {
  const { t } = useTranslation()
  const theme = useTheme()
  const paused = t("account.trouble.home")
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={updatedText ? `${updatedText}. ${paused}` : paused}
      accessibilityHint={t("account.trouble.home.hint")}
      onPress={openAccount}
      android_ripple={{ color: theme.ripple }}
      style={({ pressed }) => [
        styles.paused,
        pressed && Platform.OS === "ios" ? styles.pressed : null,
      ]}
      testID="home-sync-paused"
    >
      <View>
        {updatedText ? (
          <ThemedText type="footnote" tone="secondary">
            {updatedText}
          </ThemedText>
        ) : null}
        <ThemedText type="footnote" tone="secondary">
          {paused}
        </ThemedText>
      </View>
    </Pressable>
  )
}

function DeletedLine({ close }: { close: () => void }) {
  const { t } = useTranslation()
  return (
    <View testID="home-account-deleted">
      <ThemedText type="callout">
        {t("account.leaving.deletedElsewhere")}
      </ThemedText>
      <View style={styles.actions}>
        <Button
          variant="text"
          size="small"
          label={t("account.leaving.close")}
          onPress={close}
          testID="home-account-deleted-close"
        />
      </View>
    </View>
  )
}

function OfferLine({
  offer,
  isOneOfSeveral,
  problem,
  restore,
  close,
}: Lines & { offer: NonNullable<Lines["offer"]> }) {
  const { t } = useTranslation()
  const getSentence = useOfferSentence()
  const getTexts = useOfferedTexts()
  const { name } = offer
  const isLeft = problem === "left"
  return (
    <View testID="home-offered-text">
      <ThemedText
        type="callout"
        accessibilityLiveRegion={problem ? "polite" : "none"}
      >
        {problem
          ? t(`account.trouble.offer.${problem}`, { name })
          : getSentence(offer)}
      </ThemedText>
      {isOneOfSeveral
        ? getTexts(offer).map(({ key, text }) => (
            <ThemedText key={key} type="footnote" tone="secondary">
              {text}
            </ThemedText>
          ))
        : null}
      <View style={styles.actions}>
        {isLeft ? (
          <Button
            variant="text"
            size="small"
            label={t("account.leaving.view")}
            onPress={openAccount}
            testID="home-offered-text-view"
          />
        ) : (
          <Button
            variant="text"
            size="small"
            label={t("account.trouble.offer.restore")}
            accessibilityLabel={t("account.trouble.offer.restoreName", {
              name,
            })}
            onPress={() => void restore(offer)}
            testID="home-offered-text-restore"
          />
        )}
        <Button
          variant="text"
          size="small"
          label={t("account.trouble.offer.close")}
          onPress={() => void close(offer)}
          testID="home-offered-text-close"
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  paused: { minHeight: MinTouchTarget, justifyContent: "center" },
  pressed: { opacity: StateOpacity.pressed },
  // The labels line up with the sentence above, not with their own padding.
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginStart: -Spacing.two,
    gap: Spacing.two,
  },
})
