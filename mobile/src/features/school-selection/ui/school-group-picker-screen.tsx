import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { FlatList, StyleSheet, View } from "react-native"

import { useHeaderActions } from "@/components/chrome"
import { isDevVariant } from "@/config/variant"
import {
  ErrorNotice,
  FieldError,
  haptics,
  ListRow,
  listRowPosition,
  pageBlockStyle,
  pageContentInsets,
  RootPage,
  StatusView,
} from "@/design"
import {
  type SchoolGroupNode,
  useSchoolGroups,
} from "@/features/school-selection/data"
import { selectGroup, selectSchool } from "@/features/school-selection/store"
import { useLeaveToHome } from "@/hooks/use-leave-to-home"
import { Spacing } from "@/theme"

import {
  subtreeValues,
  type VisibleNode,
  visibleNodes,
} from "./visible-group-nodes"

// The dormant group step is a development-only deep link: production never
// mounts the picker (nor fetches groups or writes a selection) and leaves for
// Home instead, so `timecalendar://onboarding/groups` cannot open it (G3-Mo2).
export default function SchoolGroupPickerScreen() {
  return isDevVariant() ? <SchoolGroupPicker /> : <ProductionGroupsGuard />
}

function ProductionGroupsGuard() {
  useLeaveToHome()
  return null
}

// Each level of the tree indents its rows by this much, inside one section.
const INDENT = Spacing.four

const EMPTY_ROWS: readonly VisibleNode[] = []

// Confirm (the header's prominent checkmark) dismisses the whole onboarding
// Stack, not router.back(), which would strand the user on the school list. An
// empty confirm is refused: it would persist "school, no group".
function SchoolGroupPicker() {
  const { t } = useTranslation()
  const params = useLocalSearchParams<{ schoolId?: string }>()
  const schoolId = params.schoolId ?? ""
  const { groups, isLoading, isError, refetch } = useSchoolGroups(schoolId)
  const [selected, setSelected] = useState<string[]>([])
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [showGuard, setShowGuard] = useState(false)

  function onToggleLeaf(value: string) {
    haptics.selection()
    setShowGuard(false)
    setSelected((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    )
  }

  function onToggleBranch(branch: SchoolGroupNode) {
    haptics.selection()
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(branch.value)) {
        for (const value of subtreeValues(branch)) next.delete(value)
      } else {
        next.add(branch.value)
      }
      return next
    })
  }

  function onConfirm() {
    if (selected.length === 0) {
      haptics.warning()
      setShowGuard(true)
      return
    }
    haptics.success()
    selectSchool(schoolId)
    selectGroup(selected)
    router.dismissTo("/onboarding")
  }

  const headerActions = useHeaderActions({
    right:
      groups.length > 0
        ? [
            {
              icon: { ios: "checkmark", android: "check" },
              prominent: true,
              accessibilityLabel: t("onboarding.group.confirmLabel"),
              testID: "onboarding-group-confirm",
              onPress: onConfirm,
            },
          ]
        : [],
  })
  const selectedSet = new Set(selected)
  const rows = groups.length > 0 ? visibleNodes(groups, expanded) : EMPTY_ROWS

  return (
    <>
      <Stack.Screen
        options={{ title: t("onboarding.group.title"), ...headerActions }}
      />
      <RootPage
        surface="grouped"
        scrollsUnderHeader
        testID="onboarding-group-content"
        lane="standard"
        style={styles.fill}
      >
        {({ laneStyle }) => (
          <View
            style={styles.fill}
            testID={
              groups.length > 0 ? "onboarding-group-section-root" : undefined
            }
          >
            <FlatList
              data={rows}
              keyExtractor={(item) => item.node.value}
              contentInsetAdjustmentBehavior="automatic"
              testID="onboarding-group-scroll"
              style={styles.fill}
              contentContainerStyle={[laneStyle, pageContentInsets()]}
              ListHeaderComponent={
                <>
                  {isError && groups.length > 0 ? (
                    <ErrorNotice
                      compact
                      style={pageBlockStyle}
                      testID="onboarding-group-cached-error"
                      message={t("onboarding.group.error")}
                      action={{
                        label: t("onboarding.group.retry"),
                        testID: "onboarding-group-retry",
                        onPress: refetch,
                      }}
                    />
                  ) : null}
                  {showGuard ? (
                    <FieldError
                      message={t("onboarding.group.empty.selectionGuard")}
                      style={styles.guard}
                    />
                  ) : null}
                </>
              }
              ListEmptyComponent={
                isLoading ? (
                  <StatusView
                    kind="loading"
                    presentation="section"
                    title={t("onboarding.group.loading")}
                  />
                ) : isError ? (
                  <StatusView
                    kind="error"
                    presentation="section"
                    testID="onboarding-group-error"
                    title={t("errors.loadTitle")}
                    caption={t("onboarding.group.error")}
                    action={{
                      label: t("onboarding.group.retry"),
                      testID: "onboarding-group-retry",
                      onPress: refetch,
                    }}
                  />
                ) : (
                  <StatusView
                    kind="empty"
                    presentation="section"
                    symbol={{ ios: "person.3", android: "group" }}
                    title={t("onboarding.group.empty")}
                    caption={t("onboarding.group.emptyCaption")}
                    testID="onboarding-group-empty"
                  />
                )
              }
              renderItem={({ item: { node, depth }, index }) => {
                const leading =
                  depth > 0
                    ? {
                        element: <View />,
                        width: depth * INDENT,
                      }
                    : undefined
                const position = listRowPosition(index, rows.length)
                return node.children.length === 0 ? (
                  <ListRow
                    testID={`onboarding-group-leaf-${node.value}`}
                    label={node.text}
                    accessibilityLabel={t("onboarding.group.nodeLabel", {
                      name: node.text,
                    })}
                    leading={leading}
                    position={position}
                    selected={selectedSet.has(node.value)}
                    onPress={() => onToggleLeaf(node.value)}
                  />
                ) : (
                  <ListRow
                    testID={`onboarding-group-branch-${node.value}`}
                    label={node.text}
                    accessibilityLabel={
                      expanded.has(node.value)
                        ? t("onboarding.group.collapseLabel", {
                            name: node.text,
                          })
                        : t("onboarding.group.expandLabel", {
                            name: node.text,
                          })
                    }
                    leading={leading}
                    position={position}
                    expanded={expanded.has(node.value)}
                    onPress={() => onToggleBranch(node)}
                  />
                )
              }}
            />
          </View>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  // The guard is about the list right below it, so it stays close.
  guard: { marginBottom: Spacing.two },
})
