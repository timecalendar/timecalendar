import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import { ListRow, ListSection, StatusView } from "@/design"
import { Spacing } from "@/theme"

import type { AgendaColumns } from "./agenda-columns"
import { ColumnGlyph } from "./column-leading"

const IMPORT_SYMBOL = {
  ios: "calendar.badge.plus",
  android: "calendar_add_on",
} as const

// Home's no-timetable state (G3-C1) for a student with nothing at all yet: a
// student who skipped or left first-launch onboarding, or deleted their last
// calendar. The screen becomes this one message with one primary action;
// adding a personal event stays a quiet second choice.
export function HomeSetup({
  onImport,
  onAddPersonalEvent,
}: {
  onImport: () => void
  onAddPersonalEvent: () => void
}) {
  const { t } = useTranslation()
  return (
    <StatusView
      kind="empty"
      presentation="section"
      testID="home-setup"
      symbol={IMPORT_SYMBOL}
      title={t("home.import.title")}
      caption={t("home.import.caption")}
      action={{
        testID: "home-import-calendar",
        label: t("home.import.action"),
        accessibilityHint: t("home.import.hint"),
        onPress: onImport,
      }}
      secondaryAction={{
        testID: "home-setup-add-personal-event",
        label: t("home.import.addPersonal"),
        onPress: onAddPersonalEvent,
      }}
    />
  )
}

// The same offer once personal events exist: one row above the agenda, so the
// events stay in view and the import call to action still appears once.
export function HomeImportRow({
  columns,
  onImport,
}: {
  columns: AgendaColumns
  onImport: () => void
}) {
  const { t } = useTranslation()
  return (
    <ListSection testID="home-import" style={styles.importRow}>
      <ListRow
        key="import"
        testID="home-import-calendar"
        label={t("home.import.action")}
        subtitle={t("home.import.caption")}
        leading={
          columns.stacked
            ? undefined
            : {
                element: <ColumnGlyph {...IMPORT_SYMBOL} columns={columns} />,
                width: columns.leadingWidth,
              }
        }
        hint={t("home.import.hint")}
        trailing="chevron"
        onPress={onImport}
      />
    </ListSection>
  )
}

const styles = StyleSheet.create({
  importRow: { marginTop: Spacing.four, marginBottom: 0 },
})
