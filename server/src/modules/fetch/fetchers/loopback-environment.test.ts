import { fork } from "node:child_process"
import { join } from "node:path"

const importFromLoopback = (nodeEnv: string | undefined) =>
  new Promise<unknown>((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      TS_NODE_TRANSPILE_ONLY: "true",
    }
    delete env.NODE_ENV
    if (nodeEnv !== undefined) env.NODE_ENV = nodeEnv
    const child = fork(join(__dirname, "loopback-environment.fixture.ts"), [], {
      env,
      execArgv: [
        "--require",
        "ts-node/register",
        "--require",
        "tsconfig-paths/register",
      ],
      silent: true,
    })
    let result: unknown
    let stderr = ""
    child.stderr?.on("data", (chunk) => (stderr += chunk))
    child.once("message", (message) => (result = message))
    child.once("error", reject)
    child.once("exit", () =>
      result ? resolve(result) : reject(new Error(stderr)),
    )
  })

describe("loopback link in a server process", () => {
  jest.setTimeout(60_000)

  it.each([["production"], [undefined], ["preprod"]])(
    "is refused when it starts with NODE_ENV=%s",
    async (nodeEnv) => {
      await expect(importFromLoopback(nodeEnv)).resolves.toEqual({
        outcome: "refused",
        hits: 0,
      })
    },
  )

  it.each(["test", "development"])(
    "is imported when it starts with NODE_ENV=%s",
    async (nodeEnv) => {
      await expect(importFromLoopback(nodeEnv)).resolves.toEqual({
        outcome: "1 event",
        hits: 1,
      })
    },
  )
})
