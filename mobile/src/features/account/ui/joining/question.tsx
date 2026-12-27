import type {
  JoiningSheet,
  SignInIdentity,
} from "@timecalendar/client-core/sync"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Alert, StyleSheet, View } from "react-native"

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

type QuestionProps = {
  sheet: JoiningSheet
  identity: SignInIdentity
  device: DeviceKind
  /** The account has to start again: this student was not signed out before. */
  isSignedIn?: boolean
  /** Shows the values that no copy will hold. The answer is still to be given. */
  onCompare: () => void
  onAnswer: (choice: "add" | "doNotAdd") => void
  onCancel: () => void
}

/** What the student answers after a sign-in, from screens.md. */
export function JoiningQuestion(props: QuestionProps) {
  const { account, onDevice, notKept } = props.sheet
  // What would be lost is always said, even if both sides hold nothing.
  const isNothingAnywhere =
    account !== "full" && isEmpty(onDevice) && notKept.length === 0
  return isNothingAnywhere ? <EmptyAccount {...props} /> : <Ask {...props} />
}

function EmptyAccount({ identity, onAnswer, onCancel }: QuestionProps) {
  const { t } = useTranslation()
  return (
    <StepPage
      icon={{ ios: "person.crop.circle", android: "person" }}
      title={t("account.joining.title.emptyAccount")}
      hero={<IdentityLine identity={identity} testID={`${ID}-identity`} />}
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
}

function useTitle({ sheet, device }: QuestionProps): string {
  const { t } = useTranslation()
  const name = useDeviceName(device)
  if (sheet.isFromOtherAccount) return t("account.joining.title.otherAccount")
  if (hasOnlyOtherValues(sheet)) return t("account.joining.title.otherValues")
  return t("account.joining.title.add", { device: name })
}

function Ask(props: QuestionProps) {
  const { t } = useTranslation()
  const { sheet, identity, device, onCompare, onCancel } = props
  const title = useTitle(props)
  return (
    <StepPage
      icon={{ ios: "icloud.and.arrow.up", android: "cloud_upload" }}
      title={title}
      hero={
        <View style={styles.identity}>
          <IdentityLine identity={identity} testID={`${ID}-identity`} />
          {sheet.account === "full" ? null : <HadOne onTryAnother={onCancel} />}
        </View>
      }
      testID={ID}
    >
      <Sides sheet={sheet} device={device} />
      {sheet.notKept.length > 0 ? (
        <CompareLine
          text={getNotKeptText(sheet.notKept, t)}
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
      <Answers {...props} />
    </StepPage>
  )
}

function Answers({
  sheet,
  device: kind,
  isSignedIn = false,
  onAnswer,
  onCancel,
}: QuestionProps) {
  const { t } = useTranslation()
  const device = useDeviceName(kind)
  const confirmSetAside = useConfirmSetAside(sheet, device, () =>
    onAnswer("doNotAdd"),
  )
  const labels = hasOnlyOtherValues(sheet)
    ? (["account.joining.continue", "account.joining.setAside"] as const)
    : (["account.joining.add", "account.joining.doNotAdd"] as const)
  const consequence =
    sheet.notKept.length > 0
      ? t("account.joining.addErases", { device })
      : undefined
  return (
    <Choices>
      {sheet.notKept.length > 0 ? null : (
        <ThemedText type="subheadline" tone="secondary" style={styles.centered}>
          {t("account.joining.addResult", { device })}
        </ThemedText>
      )}
      <Choice
        variant="filled"
        label={t(labels[0])}
        consequence={consequence}
        onPress={() => onAnswer("add")}
        testID={`${ID}-add`}
      />
      <Choice
        variant="text"
        label={t(labels[1])}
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
      ) : null}
    </Choices>
  )
}

/** Who finds an empty account may have signed in another way before. */
function HadOne({ onTryAnother }: { onTryAnother: () => void }) {
  const { t } = useTranslation()
  const explain = () =>
    Alert.alert(
      t("account.joining.hadOne.title"),
      t("account.joining.emptyHelp"),
      [
        { text: t("account.joining.hadOne.stay"), style: "cancel" },
        { text: t("account.joining.tryAnother"), onPress: onTryAnother },
      ],
    )
  return (
    <Button
      variant="text"
      size="small"
      label={t("account.joining.change")}
      accessibilityLabel={t("account.joining.hadOne")}
      onPress={explain}
      testID={`${ID}-had-one`}
    />
  )
}

/** What this device holds, then what the account holds. */
function Sides({ sheet, device }: Pick<QuestionProps, "sheet" | "device">) {
  const { t } = useTranslation()
  const deviceName = useDeviceName(device)
  return (
    <ListSection style={styles.card}>
      <Side
        name={t(`account.device.${device}.title`)}
        contents={getContentsText(sheet.onDevice, t)}
        getSpoken={(value) =>
          `${t("account.joining.onDevice", { device: deviceName })} ${value}`
        }
        icon={{ ios: "iphone", android: "smartphone", tone: "gray" }}
        testID={`${ID}-device`}
      />
      <Side
        name={t("account.joining.account")}
        contents={
          sheet.account === "full"
            ? getContentsText(sheet.inAccount, t)
            : t("account.joining.empty")
        }
        getSpoken={(value) => `${t("account.joining.inAccount")} ${value}`}
        icon={{ ios: "icloud", android: "cloud" }}
        testID={`${ID}-account`}
      />
    </ListSection>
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
  identity: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
  },
})
