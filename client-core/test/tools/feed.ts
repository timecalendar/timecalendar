import { execFile, spawnSync } from "node:child_process"
import { promisify } from "node:util"
import type { History } from "./histories"

export type FeedClass = {
  uid: string
  title: string
  /** ISO, the time of a file without zone being read as UTC. */
  start: string
  end: string
  location: string
  /** The start as the file writes it, which begins with the day. */
  rawStart: string
}

/** One version of one file: the day it was saved, and its classes by id. */
export type Version = { day: string; classes: () => Map<string, FeedClass> }

// A repository that is gone must fail, not ask for a password.
const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" }

function git(folder: string, args: string[], input?: string): Buffer {
  const { status, stdout, stderr, error } = spawnSync(
    "git",
    ["-C", folder, ...args],
    {
      ...(input === undefined ? {} : { input }),
      maxBuffer: 2 ** 31 - 1,
      env,
    },
  )
  if (error) throw error
  if (status !== 0) throw new Error(stderr.toString("utf8").trim())
  return stdout
}

/** Fetches the history up to its pinned commit, without writing its files. */
export async function fetchHistory(folder: string, { url, commit }: History) {
  git(folder, ["init", "--quiet", "--bare"])
  await promisify(execFile)(
    "git",
    ["-C", folder, "fetch", "--quiet", "--no-tags", url, commit],
    {
      env,
    },
  )
}

/** Every saved version of every calendar file, the oldest first. */
function listVersions(folder: string, { commit, paths }: History) {
  const log = git(folder, [
    "log",
    "--no-renames",
    "--reverse",
    "--raw",
    "--no-abbrev",
    "--format=C %aI",
    commit,
    "--",
    ...(paths ?? ["*.ics", "*.ical"]),
  ]).toString("utf8")
  const files = new Map<string, { day: string; blob: string }[]>()
  let day = ""
  for (const line of log.split("\n")) {
    if (line.startsWith("C ")) day = line.slice(2, 12).replaceAll("-", "")
    const change = /^:\d+ \d+ \w+ (\w+) (\w)\t(.*)$/u.exec(line)
    if (!change) continue
    const [, blob = "", status, path = ""] = change
    const versions = files.get(path) ?? []
    files.set(path, versions)
    if (status !== "D" && versions.at(-1)?.blob !== blob)
      versions.push({ day, blob })
  }
  return [...files.values()]
}

function readBlobs(folder: string, blobs: readonly string[]): string[] {
  const output = git(folder, ["cat-file", "--batch"], `${blobs.join("\n")}\n`)
  const texts: string[] = []
  let position = 0
  while (position < output.length) {
    const headerEnd = output.indexOf("\n", position)
    const header = output.toString("utf8", position, headerEnd)
    const size = Number(header.split(" ")[2])
    if (!Number.isInteger(size)) throw new Error(`Unreadable file: ${header}`)
    texts.push(output.toString("utf8", headerEnd + 1, headerEnd + 1 + size))
    position = headerEnd + 1 + size + 1
  }
  return texts
}

const unescape = (text: string) =>
  text.replace(/\\([\\,;nN])/gu, (_, character: string) =>
    character.toLowerCase() === "n" ? "\n" : character,
  )

function isoOf(raw: string): string {
  const [, y, mo, d, h = "00", mi = "00", s = "00"] =
    /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d))?/u.exec(raw) ?? []
  return `${y}-${mo}-${d}T${h}:${mi}:${s}Z`
}

const PROPERTIES = ["UID", "SUMMARY", "DTSTART", "DTEND", "LOCATION"]

function* readClasses(file: string): Generator<FeedClass> {
  let position = file.indexOf("BEGIN:VEVENT")
  while (position !== -1) {
    const next = file.indexOf("BEGIN:VEVENT", position + 1)
    const [block = ""] = file
      .slice(position, next === -1 ? undefined : next)
      .replace(/\r?\n[ \t]/gu, "")
      .split("END:VEVENT")
    position = next
    const values = new Map<string, string>()
    for (const line of block.split(/\r?\n/u)) {
      const colon = line.indexOf(":")
      const [name = ""] = line.slice(0, colon).split(";")
      if (PROPERTIES.includes(name) && !values.has(name))
        values.set(name, line.slice(colon + 1).trim())
    }
    const uid = values.get("UID") ?? ""
    const rawStart = values.get("DTSTART")
    // Public holidays, which these files number on their own.
    if (!rawStart || uid.startsWith("Ferie") || /^\d+$/u.test(uid)) continue
    yield {
      uid,
      title: unescape(values.get("SUMMARY") ?? ""),
      start: isoOf(rawStart),
      end: isoOf(values.get("DTEND") ?? rawStart),
      location: unescape(values.get("LOCATION") ?? ""),
      rawStart,
    }
  }
}

/** The files to replay, each as its versions that hold a class. */
export function* readFiles(
  folder: string,
  history: History,
): Generator<Version[]> {
  const files = listVersions(folder, history)
  for (const [index, versions] of files.entries()) {
    if (index % (history.every ?? 1) !== 0 || versions.length === 0) continue
    const texts = readBlobs(
      folder,
      versions.map(({ blob }) => blob),
    )
    yield versions.flatMap(({ day }, version) => {
      const text = texts[version] ?? ""
      if (readClasses(text).next().done) return []
      const classes = () =>
        new Map(Array.from(readClasses(text), (event) => [event.uid, event]))
      return [{ day, classes }]
    })
  }
}
