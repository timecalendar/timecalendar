import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
// Writes the time of what reaches a server (path only), and can answer in its place. PORT TARGET LOG
import http from "node:http"
const [port, target, log] = process.argv.slice(2)
writeFileSync(log, "")
writeFileSync(log + ".mode", "up")
const mode = () => readFileSync(log + ".mode", "utf8").trim()
http
  .createServer((req, res) => {
    const path = req.url.split("?")[0],
      from = Date.now(),
      is = mode()
    let sent = 0
    const isSync = path === "/v1/sync"
    const say = (status, bytes) =>
      appendFileSync(
        log,
        JSON.stringify({
          path,
          method: req.method,
          from,
          to: Date.now(),
          status,
          sent,
          bytes,
          mode: is,
        }) + "\n",
      )
    req.on("data", (d) => (sent += d.length))
    if (is === "503") {
      res.writeHead(503)
      say(503, 0)
      return res.end("down")
    }
    if (is === "html") {
      res.writeHead(200, { "content-type": "text/html" })
      say("html", 0)
      return res.end(
        "<html><body>Welcome to the hotel. Please accept.</body></html>",
      )
    }
    if (is === "stall" && isSync) {
      say("stall", 0)
      return
    }
    const out = http.request(
      {
        host: "127.0.0.1",
        port: target,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (r) => {
        let bytes = 0
        r.on("data", (d) => (bytes += d.length))
        r.on("end", () => say(r.statusCode, bytes))
        res.writeHead(r.statusCode, r.headers)
        if (is === "cut" && isSync) {
          r.once("data", (d) => {
            res.write(d.subarray(0, d.length >> 1))
            setTimeout(() => {
              say("cut", d.length >> 1)
              res.destroy()
            }, 100)
          })
          return
        }
        r.pipe(res)
      },
    )
    out.on("error", () => {
      res.writeHead(502)
      res.end()
    })
    req.pipe(out)
  })
  .listen(Number(port), "127.0.0.1")
