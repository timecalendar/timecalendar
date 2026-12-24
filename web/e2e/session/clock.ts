import process from "node:process"

// Loaded before the built web server (`node --import`), so that a test moves
// its clock instead of waiting for hours. The server itself knows nothing of it.

const realNow = Date.now
let offset = 0

Date.now = () => realNow() + offset

process.on("message", (message: { clockOffset: number }) => {
  offset = message.clockOffset
  process.send?.({ clockOffset: offset })
})
// The message channel alone must not keep the server alive.
process.channel?.unref()
