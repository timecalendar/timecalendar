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
  "server/src/modules/account/deletion/outside",
];
const READ = /\.(json|[jt]sx?|css|swift|kt|xml|ftl|properties|html|txt|md)$/;
/** Tests hold names typed by students and schools. */
const NOT_VISIBLE =
  /\.test\.[jt]sx?$|\/(test|test-support|testing|fixtures|__fixtures__|generated)\//;

// The characters, then how HTML, JavaScript and CSS can write them.
const BANNED = new RegExp(
  [
    String.raw`[\u00b7\u2014]`,
    "&(?:middot|centerdot|mdash);",
    "&#0*(?:183|8212);",
    "&#x0*(?:b7|2014);",
    String.raw`\\u(?:00b7|2014|\{0*(?:b7|2014)\})`,
    String.raw`\\xb7`,
    String.raw`\\(?:0000b7|002014|(?:0{1,3}b7|0?2014)(?![0-9a-f]))`,
  ].join("|"),
  "i",
);

/** Removed by the rework of Home, with this exception. */
const EXCEPTIONS = /"home\.summary\.noClassesNextWithTasks_(?:one|other)"/;

// A string comes first in its own alternative, and an address in a text starts no comment. A
// quote that its line does not close is an apostrophe in a text.
const STRING = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|${"`"}(?:\\[^]|[^${"`"}\\])*${"`"}`;
const CODE = new RegExp(String.raw`${STRING}|(\/\*[^]*?\*\/|(?<!\bhttps?:)\/\/.*)`, "g");
const COMMENTS = {
  ".json": null,
  ".txt": null,
  ".md": /(<!--[^]*?-->)/g,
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
