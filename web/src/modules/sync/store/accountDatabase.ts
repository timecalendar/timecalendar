import { openDatabase } from "../../calendar/store/localDatabase"
import { ACCOUNT_SCHEMA, ACCOUNT_TABLES, type AccountRows } from "./accountRows"

/**
 * Opens the database of an account, apart from this browser's own data, which
 * stays as it is until the student signs out.
 */
export const openAccountDatabase = (
  name: string,
  onOutdated: () => void,
  onDeleted: () => void,
) =>
  openDatabase<AccountRows>(
    {
      name,
      version: 1,
      tables: ACCOUNT_TABLES,
      define: (db) => db.version(1).stores(ACCOUNT_SCHEMA),
    },
    onOutdated,
    onDeleted,
  )
