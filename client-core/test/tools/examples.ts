import { writeFileSync } from "node:fs"
import { SYNC_JSON } from "../sync/examples"

// Writes examples/sync.json from the typed examples.
writeFileSync(
  new URL("../../examples/sync.json", import.meta.url),
  `${JSON.stringify(SYNC_JSON, null, 2)}\n`,
)
