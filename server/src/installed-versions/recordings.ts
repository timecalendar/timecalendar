import { existsSync, readdirSync, readFileSync } from "fs"
import { join } from "path"
import { isAsked } from "test-utils/is-asked"
import { Recording } from "./exchange"

export const recordingsFolder = (version: string) =>
  join(__dirname, version, "recordings")

/** The old answers of a released version cannot be made again. */
export const refuseToRecordAgain = (version: string, recordAgain?: string) => {
  const folder = recordingsFolder(version)
  if (isAsked(recordAgain) || !existsSync(folder)) return
  if (readdirSync(folder).length > 0)
    throw new Error(
      `${version} already has recordings, and recording again replaces them. Give the new version its own name. If ${version} is not released yet, set RECORD_AGAIN=1. See server/README.md.`,
    )
}

export const recordingsOf = (
  version: string,
): { name: string; recording: Recording }[] =>
  readdirSync(recordingsFolder(version))
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => ({
      name: file.replace(/\.json$/, ""),
      recording: JSON.parse(
        readFileSync(join(recordingsFolder(version), file), "utf8"),
      ) as Recording,
    }))
