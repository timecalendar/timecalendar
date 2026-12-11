import { toast } from "sonner"
import { downloadIcs, slugifyFilename } from "./download"
import { buildIcsCalendar, type IcsEvent } from "./ics"

/**
 * Downloads `events` as `<slug>.ics`, named `name` in calendar apps, and says
 * so in a toast.
 */
export function exportIcs(
  events: readonly IcsEvent[],
  { name, filename = name }: { name: string; filename?: string },
) {
  if (events.length === 0) {
    toast.info("Aucun cours à exporter pour le moment")
    return
  }
  try {
    downloadIcs(slugifyFilename(filename), buildIcsCalendar(events, { name }))
  } catch {
    toast.error("Le fichier .ics n’a pas pu être créé")
    return
  }
  toast.success(
    events.length === 1
      ? "Fichier .ics téléchargé"
      : `${events.length} cours exportés en .ics`,
  )
}
