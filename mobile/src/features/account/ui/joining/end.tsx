import type {
  FieldDifference,
  JoinResult,
} from "@timecalendar/client-core/sync"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Button, StatusView, ThemedText } from "@/design"
import { Choice } from "@/features/account/ui/shared/choice"
import { Spacing } from "@/theme"

import { getContentsText } from "./contents-text"
import { JoiningPage } from "./joining-page"

const ID = "joining-end"

/** The fields that the sentence about subjects names. */
const NAMED_FIELDS: readonly string[] = ["title", "color", "note"]

function getDifferencesText(
  differences: readonly FieldDifference[],
  t: TFunction,
): string {
  const count = new Set(
    differences.map(({ kind, record }) => `${kind}:${record}`),
  ).size
  const isAboutSubjects = differences.every(
    ({ kind, field }) => kind === "subject" && NAMED_FIELDS.includes(field),
  )
  return isAboutSubjects
    ? t("account.joining.differentSubjects", { count })
    : t("account.joining.differentItems", { count })
}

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
    <JoiningPage title={t("account.joining.done")} testID={ID}>
      {classes === "loading" ? (
        <StatusView
          kind="loading"
          presentation="inline"
          title={t("account.joining.onItsWay")}
          testID={`${ID}-loading`}
        />
      ) : null}
      {classes === "ready" ? (
        <ThemedText testID={`${ID}-contents`}>
          {getContentsText(contents, t)}
        </ThemedText>
      ) : null}
      {differences.length > 0 ? (
        <View style={styles.differences}>
          <ThemedText testID={`${ID}-differences`}>
            {getDifferencesText(differences, t)}
          </ThemedText>
          <Button
            variant="outlined"
            label={t("account.joining.compare")}
            onPress={onCompare}
            testID={`${ID}-compare`}
            style={styles.compare}
          />
        </View>
      ) : null}
      <ThemedText tone="secondary">
        {t("account.joining.eachDevice")}
      </ThemedText>
      <View style={styles.choices}>
        <Choice
          variant="filled"
          label={t("account.joining.finish")}
          onPress={onDone}
          testID={`${ID}-done`}
        />
        <Choice
          variant="outlined"
          label={t("account.joining.setUpNotifications")}
          onPress={onSetUpNotifications}
          testID={`${ID}-notifications`}
        />
      </View>
    </JoiningPage>
  )
}

const styles = StyleSheet.create({
  differences: { gap: Spacing.two },
  compare: { alignSelf: "flex-start" },
  choices: { gap: Spacing.three },
})
