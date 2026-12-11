import { router, Stack, useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { SheetHeader } from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import { useDistinctSubjects } from "@/features/subject-customization/data"
import { PageRhythm } from "@/theme"

import { firstParam } from "./routes"
import { SubjectEditor } from "./subject-editor"

// The `/subject-editor?key=<normalized title>` sheet. The editor mounts only
// with the subject it edits, and only once BOTH the synced courses and the
// stored overrides are read (useDistinctSubjects' `loaded`): mounted earlier,
// its form would start empty and a Save would erase the customization. While
// pending, on a failed read, or for a key that matches nothing, a status page
// with its own Cancel stands in (the personal-event form's G3-M11 posture).
// The editor's key carries the override's stamp, so a write landing from
// elsewhere re-seeds the form instead of being overwritten by stale state.
export function SubjectEditorScreen() {
  const { t } = useTranslation()
  const params = useLocalSearchParams<{ key?: string | string[] }>()
  const key = firstParam(params.key) ?? ""
  const { subjects, loaded, error } = useDistinctSubjects()
  const entry = loaded
    ? subjects.find((candidate) => candidate.key === key)
    : undefined

  return (
    <>
      <Stack.Screen options={{ title: t("subjects.editor.title") }} />
      {entry === undefined ? (
        <SheetHeader
          testID="subject-editor"
          cancel={{
            label: t("subjects.editor.cancel"),
            onPress: () => router.back(),
          }}
        />
      ) : null}
      <RootPage
        scrollsUnderHeader={entry !== undefined}
        surface="grouped"
        lane="readable"
        testID="subject-editor-layout-owner"
      >
        {(layout) =>
          entry !== undefined ? (
            <SubjectEditor
              key={`${entry.key}@${entry.override?.updatedAt.toISOString() ?? "none"}`}
              entry={entry}
            />
          ) : (
            <View style={[layout.laneStyle, styles.statusLane]}>
              {error !== undefined ? (
                <StatusView
                  kind="error"
                  presentation="screen"
                  title={t("errors.loadTitle")}
                  caption={t("subjects.loadFailed")}
                  action={{
                    label: t("subjects.editor.goBack"),
                    onPress: () => router.back(),
                    testID: "subject-editor-error-back",
                  }}
                  testID="subject-editor-load-error"
                />
              ) : loaded ? (
                <StatusView
                  kind="empty"
                  presentation="screen"
                  symbol={{ ios: "book.closed", android: "school" }}
                  title={t("subjects.editor.notFound")}
                  action={{
                    label: t("subjects.editor.goBack"),
                    onPress: () => router.back(),
                    testID: "subject-editor-go-back",
                  }}
                  testID="subject-editor-not-found"
                />
              ) : (
                <StatusView
                  kind="loading"
                  presentation="screen"
                  title={t("subjects.loading")}
                  testID="subject-editor-loading"
                />
              )}
            </View>
          )
        }
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  statusLane: { flex: 1, paddingTop: PageRhythm.contentTop },
})
