import type { SetAside } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import type { SignOut, SignOutState } from "@/features/account/data/leaving"
import { countLeft, getOfferedOnly } from "@/features/account/data/leaving/left"
import { Choice } from "@/features/account/ui/shared/choice"
import { useFormatDay } from "@/features/account/ui/shared/day"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { RefusedRows } from "@/features/account/ui/shared/refused-rows"
import { Choices, StepPage } from "@/features/account/ui/shared/step-page"

import { LeavingWait } from "./leaving-wait"

type Actions = Pick<
  SignOut,
  "choose" | "goOn" | "viewRefused" | "closeRefused"
> & { readonly close: () => void }

const LEAVE = {
  ios: "rectangle.portrait.and.arrow.right",
  android: "logout",
} as const
const WARNING = {
  ios: "exclamationmark.triangle",
  android: "error_outline",
} as const

type StepProps<S extends SignOutState["step"]> = {
  state: Extract<SignOutState, { step: S }>
  actions: Actions
  device?: DeviceKind | undefined
}

/** One page for each step of leaving, with the texts of screens.md. */
export function SignOutSteps({
  state,
  setAside,
  actions,
  device,
}: {
  state: SignOutState
  setAside: SetAside | null
  actions: Actions
  device?: DeviceKind | undefined
}) {
  const { t } = useTranslation()
  switch (state.step) {
    case "choose":
      return (
        <Choose
          state={state}
          setAside={setAside}
          actions={actions}
          device={device}
        />
      )
    case "warn":
      return <Warn state={state} actions={actions} device={device} />
    case "refused":
      return <Refused state={state} actions={actions} />
    case "sending":
      return (
        <LeavingWait
          title={t("account.leaving.sending")}
          testID="sign-out-sending"
        />
      )
    case "leaving":
    case "done":
    case "over":
      return (
        <LeavingWait
          title={t("account.leaving.signingOut")}
          testID="sign-out-leaving"
        />
      )
  }
}

function Choose({
  state,
  setAside,
  actions,
  device,
}: StepProps<"choose"> & { setAside: SetAside | null }) {
  const { t } = useTranslation()
  const formatDay = useFormatDay()
  const names = { device: useDeviceName(device) }
  const date = setAside && formatDay(setAside.savedAt)
  return (
    <StepPage
      icon={LEAVE}
      title={t("account.leaving.signOut.title")}
      caption={t("account.leaving.signOut.body")}
      problem={
        state.hasFailed ? t("account.leaving.signOut.failed", names) : undefined
      }
      testID="sign-out-choose"
    >
      <Choices>
        <Choice
          variant="filled"
          label={t("account.leaving.keep", names)}
          onPress={() => actions.choose("keep")}
          testID="sign-out-keep"
        />
        <Choice
          variant="outlined"
          losesData
          label={t("account.leaving.remove", names)}
          consequence={
            date ? t("account.leaving.erasesCopy", { date }) : undefined
          }
          onPress={() => actions.choose("remove")}
          testID="sign-out-remove"
        />
        {date ? (
          // The copy takes the place of what the phone holds, which is erased.
          <Choice
            variant="outlined"
            losesData
            label={t("account.leaving.putBack", { date })}
            consequence={t("account.leaving.putBack.result", names)}
            onPress={() => actions.choose("putBack")}
            testID="sign-out-put-back"
          />
        ) : null}
      </Choices>
    </StepPage>
  )
}

function Warn({ state, actions, device }: StepProps<"warn">) {
  const { t } = useTranslation()
  const { choice, list } = state
  const names = {
    device: useDeviceName(device),
    count: countLeft(choice, list),
  }
  if (choice === "keep")
    return (
      <StepPage
        icon={LEAVE}
        title={t("account.leaving.signOut.title")}
        caption={t("account.leaving.keep.warning", names)}
        testID="sign-out-warn-keep"
      >
        <Choices>
          <Choice
            variant="filled"
            label={t("account.leaving.signOut")}
            onPress={actions.goOn}
            testID="sign-out-go-on"
          />
        </Choices>
      </StepPage>
    )

  return (
    <StepPage
      icon={WARNING}
      tone="destructive"
      title={t("account.leaving.signOut.title")}
      caption={t("account.leaving.remove.warning", names)}
      testID="sign-out-warn-lose"
    >
      <Choices>
        {/* Sending again cannot help what was refused, nor a text thrown away. */}
        {list.waiting.length > 0 ? (
          <Choice
            variant="filled"
            label={t("account.leaving.retry")}
            onPress={() => actions.choose(choice)}
            testID="sign-out-retry"
          />
        ) : (
          <Choice
            variant="filled"
            label={t("account.leaving.view")}
            onPress={actions.viewRefused}
            testID="sign-out-view"
          />
        )}
        <Choice
          variant="destructive"
          label={t(
            choice === "remove"
              ? "account.leaving.remove.anyway"
              : "account.leaving.putBack.anyway",
          )}
          onPress={actions.goOn}
          testID="sign-out-go-on"
        />
      </Choices>
    </StepPage>
  )
}

/** What [View] opens: the refused items, then the texts thrown away. */
function Refused({ state, actions }: Omit<StepProps<"refused">, "device">) {
  const { t } = useTranslation()
  const offered = getOfferedOnly(state.list)
  return (
    <StepPage
      icon={WARNING}
      title={t("account.leaving.refused.title")}
      testID="sign-out-refused"
    >
      {state.items.length > 0 ? (
        <RefusedRows items={state.items} testID="sign-out-refused" />
      ) : null}
      {offered.length > 0 ? (
        <ListSection
          title={t("account.trouble.offers")}
          testID="sign-out-offered"
        >
          {offered.map(({ kind, record, name }) => (
            <ListRow
              key={`${kind} ${record}`}
              label={name}
              testID={`sign-out-offered-${record}`}
            />
          ))}
        </ListSection>
      ) : null}
      <Choices>
        <Choice
          variant="filled"
          label={t("common.back")}
          onPress={actions.closeRefused}
          testID="sign-out-refused-back"
        />
      </Choices>
    </StepPage>
  )
}
