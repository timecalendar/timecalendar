import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import { ListCell, ListRow, ListSection, ThemedText } from "@/design"
import type { Deletion, DeletionState } from "@/features/account/data/leaving"
import { Choice } from "@/features/account/ui/shared/choice"
import {
  DEVICE_KIND,
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { Choices, StepPage } from "@/features/account/ui/shared/step-page"

import { LeavingWait } from "./leaving-wait"

type Actions = Pick<Deletion, "confirm" | "continueWithApple" | "skipApple"> & {
  readonly close: () => void
  readonly removeData: () => void
}

/** One page for each step of the deletion, with the texts of screens.md. */
export function DeleteSteps({
  state,
  actions,
  device = DEVICE_KIND,
}: {
  state: DeletionState
  actions: Actions
  device?: DeviceKind | undefined
}) {
  const { t } = useTranslation()
  const names = { device: useDeviceName(device) }
  if (state.step === "askingApple")
    return (
      <LeavingWait
        title={t("account.leaving.apple.progress")}
        testID="delete-asking-apple"
      />
    )
  if (state.step === "deleting" || state.step === "over")
    return (
      <LeavingWait
        title={t("account.leaving.delete.progress")}
        testID="delete-deleting"
      />
    )
  if (state.step === "done")
    return (
      <StepPage
        icon={{ ios: "checkmark", android: "check" }}
        tone="positive"
        title={t("account.leaving.delete.done")}
        caption={t("account.leaving.delete.doneBody", names)}
        testID="delete-done"
      >
        {state.needsAppleSteps ? (
          <ListSection style={styles.card}>
            <ListCell testID="delete-apple-steps">
              <ThemedText>{t("account.leaving.apple.steps")}</ThemedText>
            </ListCell>
          </ListSection>
        ) : null}
        <Choices>
          <Choice
            variant="filled"
            label={t("account.leaving.finish")}
            onPress={actions.close}
            testID="delete-finish"
          />
          <Choice
            variant="text"
            losesData
            label={t("account.leaving.remove", names)}
            onPress={actions.removeData}
            testID="delete-remove-data"
          />
        </Choices>
      </StepPage>
    )

  let problem: string | undefined
  if (state.problem === "notStarted")
    problem = t("account.trouble.notStarted", names)
  else if (state.problem)
    problem = t(`account.leaving.delete.problem.${state.problem}`)
  if (state.step === "apple")
    return (
      <StepPage
        icon={{ ios: "apple.logo", android: "lock" }}
        title={t("account.leaving.delete.title")}
        caption={t("account.leaving.apple.body")}
        problem={problem}
        testID="delete-apple"
      >
        <Choices>
          <Choice
            variant="filled"
            label={t("account.leaving.apple.continue")}
            onPress={actions.continueWithApple}
            testID="delete-continue-with-apple"
          />
          {/* Only once Apple did not go through: the account can still be deleted. */}
          {state.problem ? (
            <Choice
              variant="destructive"
              label={t("account.leaving.apple.skip")}
              onPress={actions.skipApple}
              testID="delete-skip-apple"
            />
          ) : null}
        </Choices>
      </StepPage>
    )
  return (
    <StepPage
      icon={{ ios: "trash", android: "delete" }}
      tone="destructive"
      title={t("account.leaving.delete.title")}
      problem={problem}
      testID="delete-confirm"
    >
      <ListSection style={styles.card}>
        <ListRow
          label={t("account.leaving.delete.servers")}
          subtitle={t("account.leaving.delete.serversBody")}
          leading={{
            icon: { ios: "server.rack", android: "dns", tone: "red" },
          }}
          testID="delete-servers"
        />
        <ListRow
          label={t("account.leaving.delete.browsers")}
          subtitle={t("account.leaving.delete.browsersBody")}
          leading={{
            icon: { ios: "globe", android: "language", tone: "red" },
          }}
          testID="delete-browsers"
        />
        <ListRow
          label={t("account.leaving.delete.phones")}
          subtitle={t("account.leaving.delete.phonesBody", {
            device: t(`account.device.${device}.title`),
          })}
          leading={{
            icon: { ios: "iphone", android: "smartphone", tone: "green" },
          }}
          testID="delete-phones"
        />
      </ListSection>
      <Choices>
        <Choice
          variant="destructive"
          label={t("account.leaving.delete")}
          onPress={actions.confirm}
          testID="delete-account"
        />
      </Choices>
    </StepPage>
  )
}

// The page has its own gap between blocks.
const styles = StyleSheet.create({ card: { marginBottom: 0 } })
