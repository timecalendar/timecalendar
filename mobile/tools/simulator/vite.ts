import type { Plugin } from "vite"

const KINDS_FILE = "../../../client-core/src/sync/contract/kinds.ts"
const ENGINE_FILE = "../../../client-core/test/sync/simulator/engine.ts"

/**
 * In the place of Vite, which Jest cannot load. The simulator only asks it for the
 * engine a second time, with the lists of an older version (`apps.ts`): here a second
 * copy of its modules, whose lists that same code changes before the engine reads them.
 */
export async function runnerImport<T>(
  file: string,
  { plugins }: { plugins: readonly Plugin[] },
): Promise<{ module: T }> {
  // Jest has no `import.meta.dirname`: only the name of the file is right.
  if (!file.endsWith("/engine.ts")) throw new Error(`Not the engine: ${file}`)
  let module: T | undefined
  jest.isolateModules(() => {
    const { KINDS } = jest.requireActual<{ KINDS: unknown }>(KINDS_FILE)
    for (const { name, transform } of plugins) {
      const code: unknown =
        typeof transform === "function" &&
        transform.call(null as never, "", KINDS_FILE)
      if (typeof code !== "string") throw new Error(`Not of the lists: ${name}`)
      new Function("KINDS", code)(KINDS)
    }
    module = jest.requireActual<T>(ENGINE_FILE)
  })
  return { module: module! }
}
