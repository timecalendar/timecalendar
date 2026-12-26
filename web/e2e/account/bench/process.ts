import { type ChildProcess, spawn } from "node:child_process"
import { createServer } from "node:net"
import { fileURLToPath } from "node:url"
import { listen } from "../../session/https"
import type { World } from "./preload"

const PRELOAD = fileURLToPath(new URL("preload.ts", import.meta.url))

export const freePort = async () => {
  const server = createServer()
  const port = await listen(server)
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** A server in a process of its own, ready once `path` answers. */
export async function startProcess({
  name,
  cwd,
  main,
  path,
  port,
  env,
}: {
  name: string
  cwd: string
  main: string
  path: string
  port: number
  env: Record<string, string>
}) {
  const url = `http://127.0.0.1:${port}`
  let output = ""
  const child: ChildProcess = spawn(
    process.execPath,
    ["--import", PRELOAD, main],
    {
      cwd,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      env: { PATH: process.env.PATH, PORT: String(port), ...env },
    },
  )
  for (const stream of [child.stdout, child.stderr])
    stream?.on("data", (chunk: Buffer) => {
      output += chunk.toString()
    })
  const isUp = () =>
    fetch(url + path, { signal: AbortSignal.timeout(1000) }).then(
      ({ status }) => status < 500,
      () => false,
    )
  while (!(await isUp())) {
    if (child.exitCode !== null) throw new Error(`No ${name}: ${output}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return {
    url,
    /** All that it wrote. */
    output: () => output,
    set: (world: World) =>
      new Promise<void>((resolve) => {
        child.once("message", () => resolve())
        child.send(world)
      }),
    // It waits for its open connections with a gentler signal, and stays.
    stop: () => child.kill("SIGKILL"),
  }
}

/** What a worker started, to stop in the other order, also when a start fails. */
export async function startAll<T>(
  start: (onStop: (stop: () => unknown) => void) => Promise<T>,
) {
  const stops: (() => unknown)[] = []
  const stop = async () => {
    for (const one of stops.splice(0).toReversed()) await one()
  }
  try {
    return { ...(await start((one) => stops.push(one))), stop }
  } catch (error) {
    await stop()
    throw error
  }
}
