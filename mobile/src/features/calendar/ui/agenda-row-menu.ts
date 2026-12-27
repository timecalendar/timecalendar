import type { TFunction } from "i18next"

import type { MenuAction } from "@/components/chrome"
import type { CalendarEvent } from "@/features/calendar/data"
import { isReadOnly } from "@/features/personal-events/data"

export type AgendaRowAction = "open" | "edit" | "delete" | "hide"

/**
 * A row's context menu, as Calendar's list offers it: open, then the edit and
 * delete of a personal event, or the hide of a synced (school) event.
 */
export function agendaRowMenuActions(
  event: CalendarEvent,
  t: TFunction,
): MenuAction[] {
  const open: MenuAction = {
    id: "open",
    title: t("calendar.agenda.menu.open"),
    image: "info.circle",
  }
  if (event.identity.source === "personal") {
    if (isReadOnly(event)) return [open]
    return [
      open,
      { id: "edit", title: t("calendar.agenda.menu.edit"), image: "pencil" },
      {
        id: "section-delete",
        title: "",
        displayInline: true,
        subactions: [
          {
            id: "delete",
            title: t("calendar.agenda.menu.delete"),
            image: "trash",
            attributes: { destructive: true },
          },
        ],
      },
    ]
  }
  return [
    open,
    { id: "hide", title: t("calendar.agenda.menu.hide"), image: "eye.slash" },
  ]
}

/** The menu's commands for VoiceOver / TalkBack; a plain activation already opens. */
export function agendaRowAccessibilityActions(actions: readonly MenuAction[]) {
  return actions.flatMap((action) =>
    (action.subactions ?? [action]).flatMap((leaf) =>
      leaf.id === undefined || leaf.id === "open"
        ? []
        : [{ name: leaf.id, label: leaf.title }],
    ),
  )
}
