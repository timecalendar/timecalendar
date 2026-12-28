import type { JoinResult } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import { StatusView, ThemedText } from "@/design"
import { Choice } from "@/features/account/ui/shared/choice"
import { Choices, StepPage } from "@/features/account/ui/shared/step-page"

import { CompareLine } from "./compare-line"
import { getContentsText } from "./contents-text"
import { getDifferencesText } from "./differences-text"

const ID = "joining-end"

/**
 * `classes` says whether the classes of the calendars are here. Before that, a
 * count would say less than what the account holds.
 */
export function JoiningEnd({
  result: { contents, differences },
  classes,
  onCompare,
  onSetUpNotifications,
  onDone,
}: {
  result: JoinResult
  classes: "loading" | "ready" | "missing"
  onCompare: () => void
  onSetUpNotifications: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  return (
    <StepPage
      icon={{ ios: "checkmark", android: "check" }}
      tone="positive"
      title={t("account.joining.done")}
      hero={
        classes === "loading" ? (
          <StatusView
            kind="loading"
            presentation="inline"
            title={t("account.joining.onItsWay")}
            testID={`${ID}-loading`}
          />
        ) : classes === "ready" ? (
          <ThemedText
            tone="secondary"
            style={styles.centered}
            testID={`${ID}-contents`}
          >
            {getContentsText(contents, t)}
          </ThemedText>
        ) : null
      }
      testID={ID}
    >
      {differences.length > 0 ? (
        <CompareLine
          text={getDifferencesText(differences, t)}
          onCompare={onCompare}
          testID={ID}
        />
      ) : null}
      <Choices>
        <Choice
          variant="filled"
          label={t("account.joining.finish")}
          onPress={onDone}
          testID={`${ID}-done`}
        />
        <Choice
          variant="text"
          label={t("account.joining.setUpNotifications")}
          consequence={t("account.joining.eachDevice")}
          onPress={onSetUpNotifications}
          testID={`${ID}-notifications`}
        />
      </Choices>
    </StepPage>
  )
}

const styles = StyleSheet.create({ centered: { textAlign: "center" } })
