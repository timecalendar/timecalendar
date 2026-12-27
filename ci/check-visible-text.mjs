// Keeps mid dots and em dashes out of every text a person can see: two lines, two
// columns, a gap or a real sentence separate data better. Comments are not read.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";

const VISIBLE = [
  "mobile/src",
  "mobile/modules",
  "mobile/locales",
  "mobile/store",
  "mobile/app.config.ts",
  "web/src",
  "design/src",
  "keycloak-theme/src",
  "server/src/modules/notifier",
];
const READ = /\.(json|[jt]sx?|css|swift|kt|xml|ftl|properties|html|txt)$/;
/** Tests hold names typed by students and schools. */
const NOT_VISIBLE =
  /\.test\.[jt]sx?$|\/(test|test-support|testing|fixtures|__fixtures__|generated)\//;

const BANNED = /[\u00b7\u2014]|&(?:middot|mdash|#183|#8212);|\\u\{?(?:00b7|b7|2014)\}?|\\xb7/iu;

/** Removed by the rework of Home, with this exception. */
const EXCEPTIONS = /"home\.summary\.noClassesNextWithTasks_(?:one|other)"/;

// A string comes first in its own alternative, so that "https://" starts no comment. A
// quote that its line does not close is an apostrophe in a text.
const STRING = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|${"`"}(?:\\[^]|[^${"`"}\\])*${"`"}`;
const CODE = new RegExp(String.raw`${STRING}|(\/\*[^]*?\*\/|\/\/.*)`, "g");
const COMMENTS = {
  ".json": null,
  ".txt": null,
  ".properties": /^\s*([#!].*)/gm,
  ".xml": /(<!--[^]*?-->)/g,
  ".html": /(<!--[^]*?-->)/g,
  ".ftl": /(<#--[^]*?-->|<!--[^]*?-->)/g,
};

/** The lines of a file where a person can see a banned character. */
export function findBanned(path, source) {
  const comments = COMMENTS[extname(path)];
  const text =
    comments === null
      ? source
      : source.replace(comments ?? CODE, (whole, comment) =>
          comment === undefined ? whole : whole.replace(/[^\n]/g, " "),
        );
  return text
    .split("\n")
    .flatMap((line, index) =>
      BANNED.test(line) && !EXCEPTIONS.test(line)
        ? [{ path, line: index + 1, text: line.trim() }]
        : [],
    );
}

export const isRead = (path) => READ.test(path) && !NOT_VISIBLE.test(path);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = execFileSync("git", ["ls-files", "-z", "--", ...VISIBLE], { encoding: "utf8" })
    .split("\0")
    .filter(isRead);
  const found = files.flatMap((path) => findBanned(path, readFileSync(path, "utf8")));
  for (const { path, line, text } of found)
    console.error(`::error file=${path},line=${line}::Mid dot or em dash in a visible text: ${text}`);
  console.log(`${files.length} files read, ${found.length} visible mid dots or em dashes.`);
  if (files.length === 0 || found.length > 0) process.exitCode = 1;
}
