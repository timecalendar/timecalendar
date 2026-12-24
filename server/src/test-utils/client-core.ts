import { readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(__dirname, "../../../client-core")

/**
 * The rules shared by the website and the phone app, for tests only. They are
 * read at run time: `nest build` compiles the tests too, without client-core.
 */
export const requireClientCore = <Module>(path: string): Module =>
  jest.requireActual<object>(join(ROOT, path)) as Module

export const readClientCoreJson = <Content>(path: string): Content =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8")) as Content
