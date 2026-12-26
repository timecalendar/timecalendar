import { randomBytes } from "node:crypto"
import { createRequire } from "node:module"

const PORT = process.env.TIMECALENDAR_POSTGRES_PORT ?? "37291"
export const databaseUrl = (name: string) =>
  `postgres://postgres@localhost:${PORT}/${name}`

interface PostgresClient {
  connect: () => Promise<void>
  query: <Row>(
    text: string,
    values?: readonly unknown[],
  ) => Promise<{ rows: Row[] }>
  end: () => Promise<void>
}
// The website has no Postgres client: this is the one of our server.
const { Client } = createRequire(
  new URL("../../../../server/package.json", import.meta.url),
)("pg") as { Client: new (url: string) => PostgresClient }

const connect = async (name: string) => {
  const client = new Client(databaseUrl(name))
  await client.connect()
  return client
}
const administer = async (statement: string) => {
  const client = await connect("postgres")
  try {
    await client.query(statement)
  } finally {
    await client.end()
  }
}

const nameOf = (slot: number) =>
  `timecalendar_account_e2e_${process.env.ACCOUNT_E2E_RUN}_${slot}`

/**
 * One database for each worker that runs at the same time. A worker takes the
 * one of the worker before: on a busy computer, Postgres 14 needs half a minute
 * to make one.
 */
export async function createDatabases(count: number) {
  process.env.ACCOUNT_E2E_RUN = randomBytes(6).toString("hex")
  const names = Array.from({ length: count }, (_, slot) => nameOf(slot))
  const drop = async () => {
    await Promise.all(
      names.map((name) =>
        administer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
      ),
    )
  }
  try {
    await Promise.all(
      names.map((name) => administer(`CREATE DATABASE ${name}`)),
    )
  } catch (error) {
    await drop()
    throw error
  }
  return drop
}

/** The database of a worker, empty. */
export async function takeDatabase(slot: number) {
  const name = nameOf(slot)
  const client = await connect(name)
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
  return {
    name,
    query: async <Row>(text: string, values: readonly unknown[] = []) =>
      (await client.query<Row>(text, values)).rows,
    end: () => client.end(),
  }
}
