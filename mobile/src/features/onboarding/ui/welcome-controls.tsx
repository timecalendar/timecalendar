import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import { AdaptiveContent, Button } from "@/design"
import { Spacing } from "@/theme"

type WelcomeFooterProps = {
  isLastPage: boolean
  onFinish: () => void
  onNext: () => void
}

// One full-width large button on every page: Next (tonal) until the last page,
// then the filled call to action. Same size, same stretch, same slot, so the
// footer's height never changes and the pager above it never jumps.
export function WelcomeFooter({
  isLastPage,
  onFinish,
  onNext,
}: WelcomeFooterProps) {
  const { t } = useTranslation()

  return (
    <AdaptiveContent
      testID="onboarding-footer-content"
      lane="readable"
      contentContainerStyle={styles.footer}
    >
      {isLastPage ? (
        <Button
          variant="filled"
          size="large"
          testID="onboarding-welcome-cta"
          label={t("onboarding.cta")}
          accessibilityLabel={t("onboarding.ctaLabel")}
          onPress={onFinish}
          style={styles.action}
        />
      ) : (
        <Button
          variant="tonal"
          size="large"
          testID="onboarding-next"
          label={t("onboarding.next")}
          accessibilityLabel={t("onboarding.nextLabel")}
          icon={{ ios: "arrow.forward", android: "arrow_forward" }}
          iconPosition="trailing"
          onPress={onNext}
          style={styles.action}
        />
      )}
    </AdaptiveContent>
  )
}

const styles = StyleSheet.create({
  footer: {
    paddingTop: Spacing.two,
    paddingBottom: Spacing.four,
  },
  action: { alignSelf: "stretch" },
})
