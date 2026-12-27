import assert from "node:assert/strict";
import test from "node:test";

import { findBanned, isRead } from "./check-visible-text.mjs";

const DOT = "\u00b7";
const DASH = "\u2014";
const linesOf = (path, source) => findBanned(path, source).map(({ line }) => line);

for (const [name, path, source] of [
  ["a string", "web/src/a.ts", `const a = "B204 ${DOT} 2 tasks"`],
  ["a string after an address", "web/src/a.ts", `f("https://a.b", "x ${DASH} y")`],
  ["a template literal", "web/src/a.ts", "const a = `${b} " + DOT + " ${c}`"],
  ["an escape", "web/src/a.ts", String.raw`const a = "\u00b7"`],
  ["a JSX text", "web/src/a.tsx", `<p>Today ${DOT} 2 classes</p>`],
  ["a JSX text after an apostrophe", "web/src/a.tsx", `<p>Today's classes ${DOT} 2</p>`],
  ["an HTML entity", "web/src/a.tsx", "<p>Today &middot; 2 classes</p>"],
  ["a hexadecimal entity", "web/src/a.tsx", "<p>Today &#x2014; 2 classes</p>"],
  ["an entity with zeros", "web/src/a.tsx", "<p>Today &#0183; 2 classes</p>"],
  ["a CSS escape", "web/src/a.css", String.raw`a::before { content: "\00b7" }`],
  ["a whole CSS escape", "web/src/a.css", String.raw`a::before { content: "\0000b7A" }`],
  ["a JSX text after an address", "web/src/a.tsx", `<p>https://a.b ${DOT} Help</p>`],
  ["a store listing", "mobile/store/app-store/fr-FR.md", `Cours ${DASH} examens`],
  ["a locale", "mobile/src/i18n/locales/fr.json", `{ "a": "Lundi ${DOT} 9 h" }`],
  ["an Android resource", "mobile/modules/a.xml", `<string name="a">x ${DASH} y</string>`],
  ["a Swift string", "mobile/modules/a.swift", `Text("\\(day) ${DOT} \\(room)")`],
  ["a Kotlin string", "mobile/modules/a.kt", `Text(text = "$day ${DOT} $room")`],
]) {
  test(`finds a character in ${name}`, () => {
    assert.deepEqual(linesOf(path, `\n${source}`), [2]);
  });
}

for (const [name, path, source] of [
  ["a line comment", "web/src/a.ts", `f() // x ${DOT} y`],
  ["a block comment", "mobile/modules/a.kt", `/**\n * x ${DASH} y\n */`],
  ["a JSX comment", "web/src/a.tsx", `<p>{/* x ${DASH} y */}</p>`],
  ["an XML comment", "mobile/modules/a.xml", `<!-- x\n ${DASH} y -->`],
  ["a comment after a colon", "web/src/a.ts", `f({ a:// x ${DASH} y`],
  ["another CSS escape", "web/src/a.css", String.raw`a::before { content: "\0002014" }`],
  ["a backspace", "web/src/a.ts", String.raw`const a = "\b7"`],
  ["another character", "web/src/a.ts", String.raw`const a = "\ub700"`],
  ["a time range", "web/src/a.ts", 'const a = "9:00 \u2013 10:00"'],
]) {
  test(`accepts ${name}`, () => {
    assert.deepEqual(linesOf(path, source), []);
  });
}

test("does not read the names typed in tests", () => {
  assert(isRead("web/src/modules/calendar/Tile.stories.tsx"));
  assert(!isRead("web/src/modules/calendar/Tile.test.tsx"));
  assert(!isRead("mobile/src/test-support/texts.ts"));
});
