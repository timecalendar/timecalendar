import type {
  JoiningSheet,
  SignInIdentity,
} from "@timecalendar/client-core/sync"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Alert, StyleSheet } from "react-native"

import {
  Button,
  ListRow,
  type ListRowLeading,
  ListSection,
  ThemedText,
} from "@/design"
import { hasOnlyOtherValues, isEmpty } from "@/features/account/data/joining"
import { Choice } from "@/features/account/ui/shared/choice"
import { useFormatDay } from "@/features/account/ui/shared/day"
import {
  type DeviceKind,
  useDeviceName,
} from "@/features/account/ui/shared/device"
import { IdentityLine } from "@/features/account/ui/shared/identity-line"
import { Choices, StepPage } from "@/features/account/ui/shared/step-page"

import { CompareLine } from "./compare-line"
import { getContentsText } from "./contents-text"
import { getNotKeptText } from "./differences-text"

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
  const { account, isFromOtherAccount, onDevice, inAccount, notKept } = sheet
  const deviceName = useDeviceName(device)
  const confirmSetAside = useConfirmSetAside(sheet, deviceName, () =>
    onAnswer("doNotAdd"),
  )
  const isAccountEmpty = account !== "full"
  const isNothingAdded = hasOnlyOtherValues(sheet)
  const signedIn = (
    <IdentityLine identity={identity} testID={`${ID}-identity`} />
  )

  // What would be lost is always said, even if both sides hold nothing.
  if (isAccountEmpty && isEmpty(onDevice) && notKept.length === 0)
    return (
      <StepPage
        icon={{ ios: "person.crop.circle", android: "person" }}
        title={t("account.joining.title.emptyAccount")}
        hero={signedIn}
        testID={ID}
      >
        <ThemedText tone="secondary" style={styles.centered}>
          {t("account.joining.emptyHelp")}
        </ThemedText>
        <Choices>
          <Choice
            variant="filled"
            label={t("account.joining.useAccount")}
            onPress={() => onAnswer("add")}
            testID={`${ID}-add`}
          />
          <Choice
            variant="outlined"
            label={t("account.joining.tryAnother")}
            onPress={onCancel}
            testID={`${ID}-cancel`}
          />
        </Choices>
      </StepPage>
    )

  const explainEmpty = () =>
    Alert.alert(
      t("account.joining.hadOne.title"),
      t("account.joining.emptyHelp"),
      [
        { text: t("account.joining.hadOne.stay"), style: "cancel" },
        { text: t("account.joining.tryAnother"), onPress: onCancel },
      ],
    )

  return (
    <StepPage
      icon={{ ios: "icloud.and.arrow.up", android: "cloud_upload" }}
      title={
        isFromOtherAccount
          ? t("account.joining.title.otherAccount")
          : isNothingAdded
            ? t("account.joining.title.otherValues")
            : t("account.joining.title.add", { device: deviceName })
      }
      hero={signedIn}
      testID={ID}
    >
      <ListSection style={styles.card}>
        <Side
          name={t(`account.device.${device}.title`)}
          contents={getContentsText(onDevice, t)}
          getSpoken={(value) =>
            t("account.joining.onDevice", { device: deviceName, value })
          }
          icon={{ ios: "iphone", android: "smartphone", tone: "gray" }}
          testID={`${ID}-device`}
        />
        <Side
          name={t("account.joining.account")}
          contents={
            isAccountEmpty
              ? t("account.joining.empty")
              : getContentsText(inAccount, t)
          }
          getSpoken={(value) => t("account.joining.inAccount", { value })}
          icon={{ ios: "icloud", android: "cloud", tone: "blue" }}
          testID={`${ID}-account`}
        />
      </ListSection>
      {notKept.length > 0 ? (
        <CompareLine
          text={getNotKeptText(notKept, t)}
          onCompare={onCompare}
          testID={ID}
        />
      ) : null}
      {device === "tablet" ? (
        <ThemedText
          tone="secondary"
          style={styles.centered}
          testID={`${ID}-shared`}
        >
          {t("account.joining.shared")}
        </ThemedText>
      ) : null}
      <Choices>
        <Choice
          variant="filled"
          label={t(
            isNothingAdded ? "account.joining.continue" : "account.joining.add",
          )}
          consequence={
            notKept.length > 0
              ? t("account.joining.addErases", { device: deviceName })
              : isAccountEmpty
                ? undefined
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
          onPress={confirmSetAside}
          testID={`${ID}-do-not-add`}
        />
        {isSignedIn ? (
          // The cross of the header does it too, without saying it.
          <Choice
            variant="text"
            label={t("common.cancel")}
            consequence={t("account.joining.cancelSignsOut")}
            onPress={onCancel}
            testID={`${ID}-cancel`}
          />
        ) : isAccountEmpty ? (
          <Button
            variant="text"
            label={t("account.joining.hadOne")}
            onPress={explainEmpty}
            testID={`${ID}-had-one`}
          />
        ) : null}
      </Choices>
    </StepPage>
  )
}

/** Setting data aside ends in its loss: said, then confirmed. */
function useConfirmSetAside(
  sheet: JoiningSheet,
  device: string,
  onConfirm: () => void,
) {
  const { t } = useTranslation()
  const formatDay = useFormatDay()
  // An answer is to the question that was read: not to a newer one, nor after closing.
  const shown = useRef<JoiningSheet | null>(null)
  useEffect(() => {
    shown.current = sheet
    return () => {
      shown.current = null
    }
  }, [sheet])

  return () => {
    const { replaces } = sheet
    Alert.alert(
      t("account.joining.doNotAdd.title"),
      [
        t("account.joining.doNotAddResult", { device }),
        ...(replaces
          ? [
              t("account.joining.replacesCopy", {
                date: formatDay(replaces.savedAt),
              }),
            ]
          : []),
      ].join(" "),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("account.joining.setAside"),
          style: "destructive",
          onPress: () => {
            if (shown.current === sheet) onConfirm()
          },
        },
      ],
    )
  }
}

/** What one side holds: the calendars, then the counts. */
function Side({
  name,
  contents,
  getSpoken,
  icon,
  testID,
}: {
  name: string
  contents: string
  getSpoken: (value: string) => string
  icon: Extract<ListRowLeading, { icon: unknown }>["icon"]
  testID: string
}) {
  const { t } = useTranslation()
  const [first = t("account.joining.nothing"), ...others] = contents
    .split("\n")
    .filter(Boolean)
  return (
    <ListRow
      label={name}
      subtitle={first}
      details={others}
      leading={{ icon }}
      accessibilityLabel={getSpoken([first, ...others].join(", "))}
      testID={testID}
    />
  )
}

const styles = StyleSheet.create({
  // The page has its own gap between blocks.
  card: { marginBottom: 0 },
  centered: { textAlign: "center" },
})
