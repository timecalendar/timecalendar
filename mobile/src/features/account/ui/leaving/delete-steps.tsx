import { useTranslation } from "react-i18next"

import { ThemedText } from "@/design"
import type { Deletion, DeletionState } from "@/features/account/data/leaving"
import { Choice } from "@/features/account/ui/shared/choice"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"

import { Choices, LeavingPage, LeavingWait } from "./leaving-page"

type Actions = Pick<Deletion, "confirm" | "continueWithApple" | "skipApple"> & {
  readonly close: () => void
  readonly removeData: () => void
}

/** One page for each step of the deletion, with the texts of screens.md. */
export function DeleteSteps({
  state,
  actions,
  device,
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
      <LeavingPage
        title={t("account.leaving.delete.done", names)}
        testID="delete-done"
      >
        {state.needsAppleSteps ? (
          <ThemedText testID="delete-apple-steps">
            {t("account.leaving.apple.steps")}
          </ThemedText>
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
      </LeavingPage>
    )

  let problem: string | undefined
  if (state.problem === "notStarted")
    problem = t("account.trouble.notStarted", names)
  else if (state.problem)
    problem = t(`account.leaving.delete.problem.${state.problem}`)
  const cancel = (
    <Choice
      variant="text"
      label={t("common.cancel")}
      onPress={actions.close}
      testID="delete-cancel"
    />
  )
  if (state.step === "apple")
    return (
      <LeavingPage
        title={t("account.leaving.delete.title")}
        problem={problem}
        testID="delete-apple"
      >
        <ThemedText>{t("account.leaving.apple.body")}</ThemedText>
        <Choices>
          <Choice
            variant="filled"
            label={t("account.leaving.apple.continue")}
            onPress={actions.continueWithApple}
            testID="delete-continue-with-apple"
          />
          <Choice
            variant="destructive"
            label={t("account.leaving.apple.skip")}
            onPress={actions.skipApple}
            testID="delete-skip-apple"
          />
          {cancel}
        </Choices>
      </LeavingPage>
    )
  return (
    <LeavingPage
      title={t("account.leaving.delete.title")}
      problem={problem}
      testID="delete-confirm"
    >
      <ThemedText>{t("account.leaving.delete.body", names)}</ThemedText>
      <Choices>
        <Choice
          variant="destructive"
          label={t("account.leaving.delete")}
          onPress={actions.confirm}
          testID="delete-account"
        />
        {cancel}
      </Choices>
    </LeavingPage>
  )
}
