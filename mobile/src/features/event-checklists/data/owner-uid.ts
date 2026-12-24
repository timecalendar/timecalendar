import { checklistItems, sql } from "@/db"

// Legacy imports can leave `checklist_items.event_uid` whitespace-padded
// ("  pers-1  ", before uids were trimmed on write). Every read keyed by an
// event uid matches on the TRIMMED column, so a padded item still belongs to
// the event the decoder (which trims ids) renders as "pers-1". Writes target
// items by `uuid`, so they reach a padded row unchanged.
export const ID_PADDING = " \t\n\r"

/** `checklist_items.event_uid` with legacy padding stripped, for predicates. */
export function trimmedChecklistEventUid() {
  return sql<string>`trim(${checklistItems.eventUid}, ${ID_PADDING})`
}
