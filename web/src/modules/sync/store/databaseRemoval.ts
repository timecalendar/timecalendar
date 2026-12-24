import { Dexie } from "dexie"

const PATIENCE_MS = 2000

/**
 * Asks the browser to delete a database. Resolves to whether it is gone: a tab
 * that sleeps with the database open delays it, so nobody waits for that. Its
 * rows must be cleared before.
 */
export function removeDatabase(name: string): Promise<boolean> {
  const removal = Dexie.delete(name).then(
    () => true,
    () => false,
  )
  const patience = new Promise<boolean>((resolve) => {
    setTimeout(() => resolve(false), PATIENCE_MS)
  })
  return Promise.race([removal, patience])
}
