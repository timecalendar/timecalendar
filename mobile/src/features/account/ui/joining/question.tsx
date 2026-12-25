import type {
  JoiningSheet,
  SignInIdentity,
} from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { ListCell, ListSection, ThemedText } from "@/design"
import { hasOnlyOtherValues, isEmpty } from "@/features/account/data/joining"
import { Choice } from "@/features/account/ui/shared/choice"
import { useFormatDay } from "@/features/account/ui/shared/day"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { getIdentityText } from "@/features/account/ui/shared/identity-text"
import { Spacing } from "@/theme"

import { CompareLine } from "./compare-line"
import { getContentsText } from "./contents-text"
import { getNotKeptText } from "./differences-text"
import { JoiningPage } from "./joining-page"

const ID = "joining-question"

/** What the student answers after a sign-in, from screens.md. */
export function JoiningQuestion({
  sheet,
  identity,
  device,
  isSignedIn = false,
  onCompare,
  onAnswer,
  onCancel,
}: {
  sheet: JoiningSheet
  identity: SignInIdentity
  device: DeviceKind
  /** The account has to start again: this student was not signed out before. */
  isSignedIn?: boolean
  /** Shows the values that no copy will hold. The answer is still to be given. */
  onCompare: () => void
  onAnswer: (choice: "add" | "doNotAdd") => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const {
    account,
    isFromOtherAccount,
    onDevice,
    inAccount,
    replaces,
    notKept,
  } = sheet
  const formatDay = useFormatDay()
  const deviceName = useDeviceName(device)
  const isAccountEmpty = account !== "full"
  const isNothingAdded = hasOnlyOtherValues(sheet)
  const signedIn = (
    <ThemedText tone="secondary" testID={`${ID}-identity`}>
      {getIdentityText(identity, t)}
    </ThemedText>
  )

  // What would be lost is always said, even if both sides hold nothing.
  if (isAccountEmpty && isEmpty(onDevice) && notKept.length === 0)
    return (
      <JoiningPage title={t("account.joining.title.emptyAccount")} testID={ID}>
        {signedIn}
        <ThemedText>{t("account.joining.emptyHelp")}</ThemedText>
        <View style={styles.choices}>
          <Choice
            variant="filled"
            label={t("account.joining.useAccount")}
            onPress={() => onAnswer("add")}
            testID={`${ID}-add`}
          />
          <Choice
            variant="text"
            label={t("account.joining.tryAnother")}
            onPress={onCancel}
            testID={`${ID}-cancel`}
          />
        </View>
      </JoiningPage>
    )

  return (
    <JoiningPage
      title={
        isFromOtherAccount
          ? t("account.joining.title.otherAccount")
          : isNothingAdded
            ? t("account.joining.title.otherValues")
            : t("account.joining.title.add", { device: deviceName })
      }
      testID={ID}
    >
      {signedIn}
      <ListSection>
        <ListCell testID={`${ID}-device`}>
          <Side
            name={t("account.joining.onDevice", { device: deviceName })}
            text={getContentsText(onDevice, t)}
          />
        </ListCell>
        <ListCell testID={`${ID}-account`}>
          {isAccountEmpty ? (
            <ThemedText>
              {`${t("account.joining.empty")} ${t("account.joining.emptyHelp")}`}
            </ThemedText>
          ) : (
            <Side
              name={t("account.joining.inAccount")}
              text={getContentsText(inAccount, t)}
            />
          )}
        </ListCell>
      </ListSection>
      {notKept.length > 0 ? (
        <CompareLine
          text={getNotKeptText(notKept, t)}
          onCompare={onCompare}
          testID={ID}
        />
      ) : null}
      {device === "tablet" ? (
        <ThemedText testID={`${ID}-shared`}>
          {t("account.joining.shared")}
        </ThemedText>
      ) : null}
      <View style={styles.choices}>
        <Choice
          variant="filled"
          label={t(
            isNothingAdded ? "account.joining.continue" : "account.joining.add",
          )}
          consequence={
            notKept.length > 0
              ? t("account.joining.addErases", { device: deviceName })
              : t("account.joining.addResult")
          }
          onPress={() => onAnswer("add")}
          testID={`${ID}-add`}
        />
        <Choice
          variant="outlined"
          label={t(
            isNothingAdded
              ? "account.joining.setAside"
              : "account.joining.doNotAdd",
          )}
          consequence={[
            t("account.joining.doNotAddResult", { device: deviceName }),
            ...(replaces
              ? [
                  t("account.joining.replacesCopy", {
                    date: formatDay(replaces.savedAt),
                  }),
                ]
              : []),
          ].join(" ")}
          onPress={() => onAnswer("doNotAdd")}
          testID={`${ID}-do-not-add`}
        />
        <Choice
          variant="text"
          label={t("common.cancel")}
          consequence={t(
            isSignedIn
              ? "account.joining.cancelSignsOut"
              : "account.joining.cancelResult",
          )}
          onPress={onCancel}
          testID={`${ID}-cancel`}
        />
      </View>
    </JoiningPage>
  )
}

/** One sentence, so that a screen reader reads the name with its contents. */
function Side({ name, text }: { name: string; text: string }) {
  return (
    <ThemedText>
      <ThemedText type="headline">{name}</ThemedText>
      {` ${text}`}
    </ThemedText>
  )
}

const styles = StyleSheet.create({ choices: { gap: Spacing.three } })
