import { Redirect, router, Stack } from "expo-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { AppState, Share } from "react-native"

import {
  NativeList,
  NativeListRow,
  NativeListSection,
  NativeTextEntryDialog,
} from "@/components/chrome"
import { isDevVariant } from "@/config/variant"
import {
  type BackgroundStep,
  getBackgroundSteps,
  recordsBackgroundSteps,
} from "@/features/background-refresh"
import { isDeveloperSurfaceEnabled } from "@/features/developer/access"
import { countTaskPlaces, TASK_PLACES } from "@/features/developer/data"
import {
  EnvironmentSelectorDialog,
  EnvironmentSettingsRow,
  useEnvironmentSelector,
} from "@/features/environment"
import { useTasks } from "@/features/event-checklists/data"
import { followWatchSteps, readWatchSteps } from "@/features/watch"

// Static declarations keep the selectors discoverable by the Maestro source
// guard while the chrome contract passes them to either native toolkit.
const devImportDialogSelectors = {
  dialog: { testID: "developer-dev-import-dialog" },
  input: { testID: "developer-dev-import-input" },
  message: { testID: "developer-dev-import-message" },
  cancel: { testID: "developer-dev-import-cancel" },
  submit: { testID: "developer-dev-import-submit" },
} as const

const devImportDialogIds = {
  dialog: devImportDialogSelectors.dialog.testID,
  input: devImportDialogSelectors.input.testID,
  message: devImportDialogSelectors.message.testID,
  cancel: devImportDialogSelectors.cancel.testID,
  submit: devImportDialogSelectors.submit.testID,
} as const

// The export has them all.
const SHOWN_STEPS = 50

/** How each task of this phone was found. The counts stay on this screen. */
function TaskPlacesSection() {
  const { t } = useTranslation()
  const counts = countTaskPlaces(useTasks().tasks)
  return (
    <NativeListSection
      title={t("developer.tasks.title")}
      testID="developer-section-tasks"
    >
      {TASK_PLACES.map((place) => (
        <NativeListRow
          key={place}
          kind="value"
          label={t(`developer.tasks.${place}`)}
          value={String(counts[place])}
          testID={`developer-tasks-${place}`}
        />
      ))}
    </NativeListSection>
  )
}

/**
 * The steps of the phone with those of the watch, in the order of time. The watch can prepare
 * two sizes of its face in the same millisecond: that is one step.
 */
function withPhoneSteps(watchSteps: BackgroundStep[]): BackgroundStep[] {
  const steps = [...getBackgroundSteps(), ...watchSteps]
  const byKey = new Map(steps.map((step) => [`${step.at}-${step.name}`, step]))
  return [...byKey.values()].sort((a, b) => a.at - b.at)
}

/**
 * What the app did for the messages that came in the background, and what the watch did with
 * the documents. The newest is first.
 */
function BackgroundStepsSection() {
  const { t } = useTranslation()
  const [steps, setSteps] = useState(getBackgroundSteps)

  useEffect(() => {
    let isGone = false
    const show = (watchSteps: BackgroundStep[]) => {
      if (!isGone) setSteps(withPhoneSteps(watchSteps))
    }
    const read = () => void readWatchSteps().then(show)
    read()
    // A message can arrive while this screen waits in the background.
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") read()
    })
    const stopFollowing = followWatchSteps(show)
    return () => {
      isGone = true
      appState.remove()
      stopFollowing()
    }
  }, [])

  const exportSteps = async () => {
    const lines = withPhoneSteps(await readWatchSteps()).map(
      ({ name, at }) => `${new Date(at).toISOString()} ${name}`,
    )
    await Share.share({ message: lines.join("\n") }).catch(() => undefined)
  }

  return (
    <NativeListSection
      title={t("developer.background.title")}
      testID="developer-section-background"
    >
      <NativeListRow
        kind="action"
        label={t("developer.background.export")}
        icon={{ ios: "square.and.arrow.up", android: "share" }}
        onPress={() => void exportSteps()}
        testID="developer-background-export"
      />
      {steps
        .slice(-SHOWN_STEPS)
        .reverse()
        .map(({ name, at }, index) => (
          <NativeListRow
            key={`${at}-${name}`}
            kind="value"
            label={name}
            value={new Date(at).toISOString().slice(5, 23).replace("T", " ")}
            testID={`developer-background-step-${index}`}
          />
        ))}
    </NativeListSection>
  )
}

export function DeveloperScreen() {
  const { t } = useTranslation()
  const [importOpen, setImportOpen] = useState(false)
  const [token, setToken] = useState("")
  const environmentSelector = useEnvironmentSelector()

  if (!isDeveloperSurfaceEnabled()) return <Redirect href="/settings" />

  const openImport = () => {
    setToken("")
    setImportOpen(true)
  }

  const submitImport = (currentValue: string) => {
    const value = currentValue.trim()
    if (value.length === 0) return
    setImportOpen(false)
    router.push({ pathname: "/dev-import", params: { token: value } })
  }

  return (
    <>
      <Stack.Screen options={{ title: t("developer.title") }} />
      <NativeList>
        {/* One group, not three one-row sections: the backend switch, the
            dev-only token import and the component gallery. */}
        <NativeListSection testID="developer-section-tools">
          <EnvironmentSettingsRow selector={environmentSelector} />
          {isDevVariant() ? (
            <NativeListRow
              kind="action"
              label={t("developer.devImport.label")}
              hint={t("developer.devImport.hint")}
              icon={{ ios: "square.and.arrow.down", android: "download" }}
              onPress={openImport}
              testID="developer-dev-import"
            />
          ) : null}
          <NativeListRow
            kind="navigation"
            href="/developer/gallery"
            label={t("developer.gallery.label")}
            hint={t("developer.gallery.hint")}
            icon={{ ios: "square.grid.2x2", android: "grid_view" }}
            testID="developer-gallery"
          />
        </NativeListSection>
        <TaskPlacesSection />
        {recordsBackgroundSteps() ? <BackgroundStepsSection /> : null}
      </NativeList>
      <EnvironmentSelectorDialog selector={environmentSelector} />
      {importOpen ? (
        <NativeTextEntryDialog
          title={t("developer.devImport.dialogTitle")}
          initialValue=""
          label={t("developer.devImport.fieldLabel")}
          placeholder={t("developer.devImport.placeholder")}
          message={null}
          inputKind="code"
          cancelLabel={t("common.cancel")}
          submitLabel={t("developer.devImport.submit")}
          pending={false}
          submitDisabled={token.trim().length === 0}
          ids={devImportDialogIds}
          onChange={setToken}
          onSubmit={submitImport}
          onCancel={() => setImportOpen(false)}
        />
      ) : null}
    </>
  )
}
