import type { RefusedItem, SetAside } from "@timecalendar/client-core/sync"
import { formatInTimeZone } from "date-fns-tz"
import { enUS, fr } from "date-fns/locale"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection, ThemedText } from "@/design"
import type { SignOut, SignOutState } from "@/features/account/data/leaving"
import { Choice } from "@/features/account/ui/shared/choice"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { resolveLocale } from "@/features/calendar/data/format"
import { useDisplayZone } from "@/features/settings/prefs"

import { Choices, LeavingPage, LeavingWait } from "./leaving-page"

type Actions = Pick<
  SignOut,
  "choose" | "goOn" | "viewRefused" | "closeRefused"
> & { readonly close: () => void }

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
  const { t, i18n } = useTranslation()
  const zone = useDisplayZone()
  const names = { device: useDeviceName(device) }
  return (
    <LeavingPage
      title={t("account.leaving.signOut.title")}
      problem={
        state.hasFailed ? t("account.leaving.signOut.failed", names) : undefined
      }
      testID="sign-out-choose"
    >
      <ThemedText>{t("account.leaving.signOut.body")}</ThemedText>
      <Choices>
        <Choice
          variant="filled"
          label={t("account.leaving.keep", names)}
          consequence={t("account.leaving.keep.result")}
          onPress={() => actions.choose("keep")}
          testID="sign-out-keep"
        />
        <Choice
          variant="outlined"
          label={t("account.leaving.remove", names)}
          consequence={t("account.leaving.remove.result")}
          onPress={() => actions.choose("remove")}
          testID="sign-out-remove"
        />
        {setAside ? (
          <Choice
            variant="outlined"
            label={t("account.leaving.putBack", {
              date: formatInTimeZone(setAside.savedAt, zone, "d MMMM", {
                locale: resolveLocale(i18n.language) === "fr" ? fr : enUS,
              }),
            })}
            consequence={t("account.leaving.putBack.result", names)}
            onPress={() => actions.choose("putBack")}
            testID="sign-out-put-back"
          />
        ) : null}
        <Cancel onPress={actions.close} />
      </Choices>
    </LeavingPage>
  )
}

function Warn({ state, actions, device }: StepProps<"warn">) {
  const { t } = useTranslation()
  const { choice, list } = state
  const names = { device: useDeviceName(device), count: list.count }
  if (choice === "keep")
    return (
      <LeavingPage
        title={t("account.leaving.signOut.title")}
        testID="sign-out-warn-keep"
      >
        <ThemedText>{t("account.leaving.keep.warning", names)}</ThemedText>
        <Choices>
          <Choice
            variant="filled"
            label={t("account.leaving.signOut")}
            onPress={actions.goOn}
            testID="sign-out-go-on"
          />
          <Cancel onPress={actions.close} />
        </Choices>
      </LeavingPage>
    )

  // Sending again cannot help an item that the account refused.
  const isOnlyRefused = list.waiting.length === 0 && list.refused.length > 0
  return (
    <LeavingPage
      title={t("account.leaving.signOut.title")}
      testID="sign-out-warn-lose"
    >
      <ThemedText>{t("account.leaving.remove.warning", names)}</ThemedText>
      <Choices>
        {isOnlyRefused ? (
          <Choice
            variant="filled"
            label={t("account.leaving.view")}
            onPress={actions.viewRefused}
            testID="sign-out-view"
          />
        ) : (
          <Choice
            variant="filled"
            label={t("account.leaving.retry")}
            onPress={() => actions.choose(choice)}
            testID="sign-out-retry"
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
        <Cancel onPress={actions.close} />
      </Choices>
    </LeavingPage>
  )
}

const isTooLong = ({ refused }: RefusedItem) =>
  refused.length > 0 && refused.every(({ reason }) => reason === "too_long")

function Refused({ state, actions }: Omit<StepProps<"refused">, "device">) {
  const { t } = useTranslation()
  return (
    <LeavingPage
      title={t("account.leaving.refused.title")}
      testID="sign-out-refused"
    >
      <ListSection>
        {state.items.map((item) => (
          <ListRow
            key={`${item.kind} ${item.record}`}
            label={item.name}
            subtitle={
              isTooLong(item) ? t("account.leaving.refused.tooLong") : undefined
            }
            testID={`sign-out-refused-${item.record}`}
          />
        ))}
      </ListSection>
      <Choices>
        <Choice
          variant="filled"
          label={t("common.back")}
          onPress={actions.closeRefused}
          testID="sign-out-refused-back"
        />
      </Choices>
    </LeavingPage>
  )
}

function Cancel({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation()
  return (
    <Choice
      variant="text"
      label={t("common.cancel")}
      onPress={onPress}
      testID="sign-out-cancel"
    />
  )
}
