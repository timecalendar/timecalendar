import { readdirSync, readFileSync } from "fs"
import { join } from "path"
import { Recording } from "./exchange"

export const recordingsFolder = (version: string) =>
  join(__dirname, version, "recordings")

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
