import { readBackendResetJournal } from "@/storage"

import { getBackendEnvironmentCapability } from "./runtime"

/**
 * Whether a change of server was cut and has to end first. A production build can never
 * have started one: a journal there is residue.
 */
export const isBackendResetCut = (): boolean =>
  readBackendResetJournal().state !== "absent" &&
  getBackendEnvironmentCapability() !== "production"
