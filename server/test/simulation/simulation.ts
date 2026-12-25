import { join } from "node:path"
import { inspect } from "node:util"
import { MessageChannel, Worker } from "node:worker_threads"
import { RealServer } from "./real-server"

// The simulator of client-core on the real server, with Postgres. No Redis: the
// queue and the rate limits are replaced.
//
//   SIMULATE="--minutes 60 --failures folder" pnpm simulate
//   SIMULATE="--case 'contract 5'" pnpm simulate
//   PLANTED_BUG=noIds pnpm simulate         a bug in the server: is it found?
//
// The arguments are those of `client-core/test/tools/simulate.ts`. The scripts
// run in a thread of their own, which stops while the server works: nothing else
// moves meanwhile, so a script plays as it does on the model.

const CLIENT_CORE = join(__dirname, "../../../client-core")

const { PLANTED_BUG, SIMULATE = "" } = process.env
const ARGUMENTS = PLANTED_BUG ? `--planted ${PLANTED_BUG}` : SIMULATE

type Call = { name: string; now: number; given: unknown[] }

const isQuote = /'([^']*)'|(\S+)/gu
const readArguments = (text: string) =>
  [...text.matchAll(isQuote)].map(([, quoted, plain]) => quoted ?? plain)

it("plays the scripts", async () => {
  const server = new RealServer()
  await server.start()

  const { port1, port2 } = new MessageChannel()
  const signal = new Int32Array(new SharedArrayBuffer(4))
  const answer = (content: object) => {
    port1.postMessage(JSON.stringify(content))
    Atomics.store(signal, 0, 1)
    Atomics.notify(signal, 0)
  }
  port1.on("message", (message: string) => {
    server.call(JSON.parse(message) as Call).then(
      (value) => answer({ value }),
      (error: Error) => answer({ failure: inspect(error) }),
    )
  })

  const thread = new Worker(join(CLIENT_CORE, "test/tools/run.mjs"), {
    argv: ["simulate", ...readArguments(ARGUMENTS)],
    workerData: { port: port2, signal },
    transferList: [port2],
  })
  const code = await new Promise<number>((resolve, reject) => {
    thread.on("error", reject)
    thread.on("exit", resolve)
  })
  port1.close()
  expect(code).toBe(0)
}, 2_000_000_000)
