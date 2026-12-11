import { router, Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet, View } from "react-native"

import { useHeaderActions } from "@/components/chrome"
import { isDevVariant } from "@/config/variant"
import {
  ErrorNotice,
  FieldError,
  haptics,
  ListRow,
  ListSection,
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

type VisibleNode = { node: SchoolGroupNode; depth: number }

// The rows on screen: every root node, then each expanded branch's children
// directly under it, so the hierarchy expands inline instead of appending a
// section per branch at the bottom.
function visibleNodes(
  nodes: readonly SchoolGroupNode[],
  expanded: ReadonlySet<string>,
  depth = 0,
): VisibleNode[] {
  return nodes.flatMap((node) => [
    { node, depth },
    ...(node.children.length > 0 && expanded.has(node.value)
      ? visibleNodes(node.children, expanded, depth + 1)
      : []),
  ])
}

function subtreeValues(node: SchoolGroupNode): string[] {
  return [node.value, ...node.children.flatMap(subtreeValues)]
}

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
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            testID="onboarding-group-scroll"
            style={styles.fill}
            contentContainerStyle={[laneStyle, pageContentInsets()]}
          >
            {isLoading && (
              <StatusView
                kind="loading"
                presentation="section"
                title={t("onboarding.group.loading")}
              />
            )}

            {isError &&
              (groups.length > 0 ? (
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
              ) : (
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
              ))}

            {!isLoading && !isError && groups.length === 0 && (
              <StatusView
                kind="empty"
                presentation="section"
                symbol={{ ios: "person.3", android: "group" }}
                title={t("onboarding.group.empty")}
                caption={t("onboarding.group.emptyCaption")}
                testID="onboarding-group-empty"
              />
            )}

            {showGuard && (
              <FieldError
                message={t("onboarding.group.empty.selectionGuard")}
                style={styles.guard}
              />
            )}

            {groups.length > 0 && (
              <ListSection testID="onboarding-group-section-root">
                {visibleNodes(groups, expanded).map(({ node, depth }) => {
                  const leading =
                    depth > 0
                      ? {
                          element: <View />,
                          width: depth * INDENT,
                        }
                      : undefined
                  return node.children.length === 0 ? (
                    <ListRow
                      key={node.value}
                      testID={`onboarding-group-leaf-${node.value}`}
                      label={node.text}
                      accessibilityLabel={t("onboarding.group.nodeLabel", {
                        name: node.text,
                      })}
                      leading={leading}
                      selected={selectedSet.has(node.value)}
                      onPress={() => onToggleLeaf(node.value)}
                    />
                  ) : (
                    <ListRow
                      key={node.value}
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
                      expanded={expanded.has(node.value)}
                      onPress={() => onToggleBranch(node)}
                    />
                  )
                })}
              </ListSection>
            )}
          </ScrollView>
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
