// What Node makes of the same 65,536 titles, for the comparison on Hermes.
import { createHash } from "node:crypto"
import { existsSync, statSync, writeFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath } from "node:url"

registerHooks({
  resolve(name, context, next) {
    if (!name.startsWith(".")) return next(name, context)
    const url = new URL(name, context.parentURL)
    const path = fileURLToPath(url)
    if (existsSync(path) && statSync(path).isDirectory()) return next(`${url}/index.ts`, context)
    return next(existsSync(path) ? name : `${url}.ts`, context)
  },
})
const { foldExamText } = await import("../client-core/src/exams/detection.ts")
const { normalizeSubjectKey } = await import("../client-core/src/subjects/key.ts")
const parts = []
for (let code = 0; code <= 0xffff; code++) {
  const t = ` A${String.fromCharCode(code)}  É `
  parts.push(normalizeSubjectKey(t), foldExamText(t))
}
const text = JSON.stringify(parts)
writeFileSync(process.argv[2], text)
console.log(`Unicode ${process.versions.unicode}, digest ${createHash("sha256").update(text).digest("hex").slice(0, 32)}`)
