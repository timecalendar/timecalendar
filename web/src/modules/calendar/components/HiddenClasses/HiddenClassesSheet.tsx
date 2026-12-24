import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined"
import Stack from "@mui/material/Stack"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import { EmptyState, ResponsiveSheet } from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import { formatClassDate } from "../../business/dateHelpers"
import type { HiddenClasses } from "../../business/hiddenClasses"
import { useSavedMessage } from "../../business/useSavedMessage"
import { workspaceActions, type SavedEdit } from "../../store/calendarStore"
import { HiddenRowUI } from "./HiddenRowUI"
import { HiddenSectionUI } from "./HiddenSectionUI"

export type HiddenClassesSheetProps = {
  open: boolean
  hidden: HiddenClasses
  onClose: () => void
}

/** Everything the student hid, by name and one by one, to show it again. */
export function HiddenClassesSheet({
  open,
  hidden: { names, classes, gone },
  onClose,
}: HiddenClassesSheetProps) {
  const { t } = useTranslation("calendar")
  const toast = useToast()
  const savedMessage = useSavedMessage()
  const listRef = useRef<HTMLDivElement>(null)

  const show = async (
    edit: Promise<SavedEdit<unknown> | null>,
    message = t("hiddenClasses.toast.shown"),
  ) => {
    const saved = await edit
    if (!saved) return
    // The button that had the focus goes away with its row.
    listRef.current?.focus()
    toast(savedMessage(message), {
      action: {
        label: t("hiddenClasses.toast.undo"),
        onClick: () => void saved.undo(),
      },
    })
  }

  const isEmpty = names.length + classes.length + gone.length === 0

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      width={500}
      title={t("hiddenClasses.title")}
    >
      <Stack
        ref={listRef}
        tabIndex={-1}
        spacing={5}
        sx={{ pb: 2, outline: "none" }}
      >
        {isEmpty && (
          <EmptyState
            size="compact"
            titleComponent="h3"
            icon={<VisibilityOffOutlined />}
            title={t("hiddenClasses.empty")}
            description={t("hiddenClasses.emptyHint")}
          />
        )}
        {names.length > 0 && (
          <HiddenSectionUI title={t("hiddenClasses.byName")}>
            {names.map(({ key, title, color, sessions }) => (
              <HiddenRowUI
                key={key}
                title={title}
                detail={t("hiddenClasses.sessions", { count: sessions })}
                color={color}
                onShow={() => void show(workspaceActions.showSubject(key))}
              />
            ))}
          </HiddenSectionUI>
        )}
        {classes.length > 0 && (
          <HiddenSectionUI title={t("hiddenClasses.oneByOne")}>
            {classes.map((event) => (
              <HiddenRowUI
                key={event.key}
                title={event.title}
                detail={formatClassDate(event)}
                color={event.color}
                onShow={() => void show(workspaceActions.showClass(event))}
              />
            ))}
          </HiddenSectionUI>
        )}
        {gone.length > 0 && (
          <HiddenSectionUI
            title={t("hiddenClasses.gone")}
            hint={t("hiddenClasses.goneHint")}
          >
            {gone.map((copy) => (
              <HiddenRowUI
                key={`${copy.uid} ${copy.titleKey} ${copy.start}`}
                title={copy.title.trim()}
                detail={formatClassDate(copy)}
                isGone
                onShow={() =>
                  void show(
                    workspaceActions.showClass(copy),
                    t("hiddenClasses.toast.forgotten"),
                  )
                }
              />
            ))}
          </HiddenSectionUI>
        )}
      </Stack>
    </ResponsiveSheet>
  )
}
