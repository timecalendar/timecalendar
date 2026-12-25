import { migrate } from "drizzle-orm/expo-sqlite/migrator"

import { recordUnknownError } from "@/firebase"

import { db, placeLearnedFields } from "./index"
import migrations from "./migrations/migrations"
import { eraseExpiredCopy } from "./sync-operations"

// Rejections must reach the root readiness gate so consumers cannot read a
// partially initialized schema. Drizzle skips already-applied migrations.
export async function runMigrations(): Promise<void> {
  try {
    await migrate(db, migrations)
  } catch (error) {
    recordUnknownError(error, "Database migration failed at startup")
    throw error
  }
  try {
    eraseExpiredCopy(db, new Date())
  } catch (error) {
    // The app opens anyway, and tries again at the next start.
    recordUnknownError(error, "Erasing the copy set aside failed at startup")
  }
  try {
    const refused = placeLearnedFields(new Date())
    // They stay in the copy. Names only: a value belongs to the student.
    if (refused.length > 0)
      recordUnknownError(
        new Error(`Learned fields refused: ${refused.join(", ")}`),
        "Placing the learned fields at startup",
      )
  } catch (error) {
    // All of it was undone. The same: it tries again at the next start.
    recordUnknownError(error, "Placing the learned fields failed at startup")
  }
}
