import { router } from "expo-router"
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
import { MinTouchTarget, Spacing, StateOpacity, useTheme } from "@/theme"

import { isSameItem, useOfferSentence, useRestore } from "./use-restore"

const openAccount = () => router.push("/account")

/** What Home says about the account: two lines at most, and most often none. */
export function useHomeAccountLines() {
  const { state } = useAccount()
  const offers = useOffers()
  const { problem, restore, close } = useRestore()
  // Meanwhile another device may have brought the text back.
  const told =
    problem && offers?.some((one) => isSameItem(one, problem.offer))
      ? problem
      : null
  return {
    // The student has to do something. A problem on our side is not one.
    isPaused:
      state.status === "sessionEnded" || state.status === "updateRequired",
    offer: told?.offer ?? offers?.find(({ closed }) => !closed) ?? null,
    problem: told?.reason ?? null,
    restore,
    close,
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
  if (!lines.isPaused && !lines.offer) return null
  return (
    <View style={style}>
      {lines.isPaused ? <SyncPausedLine updatedText={updatedText} /> : null}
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
        <ThemedText type="footnote" tone="secondary">
          {updatedText
            ? t("account.trouble.home.updated", { updated: updatedText })
            : paused}
        </ThemedText>
      </View>
    </Pressable>
  )
}

function OfferLine({
  offer,
  problem,
  restore,
  close,
}: Lines & { offer: NonNullable<Lines["offer"]> }) {
  const { t } = useTranslation()
  const getSentence = useOfferSentence()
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
