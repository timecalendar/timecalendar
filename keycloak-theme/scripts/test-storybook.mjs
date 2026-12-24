/**
 * Opens every story of storybook-static, at phone and desktop size, in light
 * and in dark, and fails on any accessibility error. The four runs are
 * independent, so they run together.
 */
import { spawn } from "node:child_process"
import { createReadStream } from "node:fs"
import { stat } from "node:fs/promises"
import { createServer } from "node:http"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../storybook-static", import.meta.url))
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
}

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost")
  const path = normalize(decodeURIComponent(pathname))
  const file = join(root, path.endsWith("/") ? `${path}index.html` : path)
  const found = await stat(file).catch(() => undefined)
  if (!found?.isFile()) {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, {
    "Content-Type": contentTypes[extname(file)] ?? "application/octet-stream",
  })
  createReadStream(file).pipe(response)
})

const run = (url, viewport, colorScheme) =>
  new Promise((resolve) => {
    const child = spawn(
      "test-storybook",
      ["--url", url, "--maxWorkers", "2", "--ci"],
      {
        env: {
          ...process.env,
          STORYBOOK_VIEWPORT: viewport,
          STORYBOOK_COLOR_SCHEME: colorScheme,
        },
      },
    )
    let output = ""
    child.stdout.on("data", (chunk) => (output += chunk))
    child.stderr.on("data", (chunk) => (output += chunk))
    child.on("exit", (status) => {
      console.log(`\n${viewport}, ${colorScheme}\n${output}`)
      resolve(status === 0)
    })
  })

// Port 0: any free port, so several checkouts can run this together.
server.listen(0, "127.0.0.1", async () => {
  const url = `http://127.0.0.1:${server.address().port}`
  const results = await Promise.all(
    ["phone", "desktop"].flatMap((viewport) =>
      ["light", "dark"].map((scheme) => run(url, viewport, scheme)),
    ),
  )
  server.close()
  process.exit(results.every(Boolean) ? 0 : 1)
})
