import { connect, createServer, type Socket } from "node:net"
import { Redis } from "ioredis"
import { listen } from "../../session/https"

const REDIS_PORT = Number(process.env.TIMECALENDAR_REDIS_PORT ?? 37292)
export const REDIS_URL = `redis://127.0.0.1:${REDIS_PORT}`

/** Removes the keys of one test worker from the Redis that everybody shares. */
export const forgetKeys = async (prefix: string) => {
  const redis = new Redis(REDIS_PORT, "127.0.0.1")
  for await (const keys of redis.scanStream({
    match: `${prefix}*`,
    count: 1000,
  }))
    if ((keys as string[]).length > 0) await redis.del(keys as string[])
  redis.disconnect()
}

/** The way to Redis, that a test can close and open again. */
export const startWayToRedis = async () => {
  const sockets = new Set<Socket>()
  let isOpen = true
  const server = createServer((client) => {
    if (!isOpen) return void client.destroy()
    const redis = connect(REDIS_PORT, "127.0.0.1")
    for (const [socket, other] of [
      [client, redis],
      [redis, client],
    ] as const) {
      sockets.add(socket)
      socket.on("error", () => other.destroy())
      socket.on("close", () => {
        sockets.delete(socket)
        other.destroy()
      })
      socket.pipe(other)
    }
  })
  const close = () => {
    isOpen = false
    for (const socket of sockets) socket.destroy()
  }
  return {
    port: await listen(server),
    close,
    open: () => {
      isOpen = true
    },
    stop: () => {
      close()
      server.close()
    },
  }
}
