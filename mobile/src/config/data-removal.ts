// "Retirer les données de ce téléphone" (cloud sync, D04). From the first erase
// until the app restarts, work that started before may still finish: a timetable
// answer, a widget refresh, the registration for alerts. Every seam that writes on
// the phone reads this and writes nothing. Only the restart ends it.
export type DataRemoval = "none" | "running" | "failed"

let removal: DataRemoval = "none"
const listeners = new Set<() => void>()

export const getDataRemoval = (): DataRemoval => removal

export const isRemovingData = (): boolean => removal !== "none"

export function setDataRemoval(next: DataRemoval): void {
  removal = next
  for (const listener of listeners) listener()
}

export function subscribeDataRemoval(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
