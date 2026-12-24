import { readdirSync, readFileSync } from "node:fs"
import { lightColors } from "@timecalendar/design/tokens"
import { describe, expect, it } from "vitest"

const read = (file: string) =>
  readFileSync(`${import.meta.dirname}/email/${file}`, "utf8")
const readTexts = (language: string) =>
  Object.fromEntries(
    read(`messages/messages_${language}.properties`)
      .split("\n")
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => [
        line.slice(0, line.indexOf("=")),
        line.slice(line.indexOf("=") + 1),
      ]),
  )
const files = (folder: string) =>
  readdirSync(`${import.meta.dirname}/email/${folder}`)

const fr = readTexts("fr")
const en = readTexts("en")
const templates = ["html", "text"].flatMap((folder) =>
  files(folder).map((file) => [`${folder}/${file}`, read(`${folder}/${file}`)]),
)
const all = templates.map(([, content]) => content).join("\n")

describe("the emails", () => {
  it("have the same texts in both languages, and none left in English", () => {
    expect(Object.keys(fr)).toEqual(Object.keys(en))
    for (const key of Object.keys(fr).filter((name) => name !== "tcColon"))
      expect(fr[key], key).not.toBe(en[key])
  })

  it("write every text that they use, and use every text", () => {
    const used = [...all.matchAll(/msg\("(tc\w+)"/g)].map(([, key]) => key)
    const own = Object.keys(fr).filter((key) => key.startsWith("tc"))
    expect(new Set(used)).toEqual(new Set(own))
  })

  it("have no straight apostrophe, which Keycloak removes", () => {
    const texts = [...Object.values(fr), ...Object.values(en)]
    expect(texts.join("")).not.toContain("'")
  })

  it("exist in HTML and in plain text", () => {
    expect(files("text")).toEqual(
      files("html").filter((file) => file !== "template.ftl"),
    )
  })

  it.each(templates)("%s loads nothing from the network", (_, content) => {
    expect(content).not.toMatch(/<img|<link|<script|src=|url\(|@import/i)
  })

  it("take their colours from the design system", () => {
    const known = JSON.stringify(lightColors).toUpperCase()
    for (const [color] of all.matchAll(/#[0-9A-F]{6}\b/gi))
      expect(known).toContain(color.toUpperCase())
  })
})
