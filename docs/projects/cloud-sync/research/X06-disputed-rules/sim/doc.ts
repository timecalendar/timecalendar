import { newDatabaseFile } from "../src/client-schema.ts"
import { DOC_MIGRATION, DocClient } from "../src/doc-client.ts"
import { DOC_SCHEMA_SQL, getDoc, putDoc } from "../src/doc-server.ts"
import type { Data } from "../src/shared.ts"
import type { Client, Variant } from "./variant.ts"

const strip = (data: Data): Data => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null))
const doc: Variant = {
  name: process.env.VARIANT ?? "document",
  schema: DOC_SCHEMA_SQL,
  newFile: (path) => newDatabaseFile(path, DOC_MIGRATION),
  isWrite: () => true,
  client: (store, options) => Object.assign(new DocClient(store, options), { refused: () => [] }) as unknown as Client,
  server: (pool) => ({
    handle: (request) => (request.type === "put" ? putDoc(pool, request) : getDoc(pool, request)),
    async reset(accounts) {
      for (const a of accounts) await pool.query("insert into sync_document (account_id) values ($1)", [a])
    },
    async dump(account) {
      const doc = (await pool.query("select doc from sync_document where account_id = $1", [account])).rows[0].doc as Record<string, Data>
      return new Map(Object.entries(doc).map(([name, data]) => [name, strip(data)]))
    },
    snapshot: async (account) => (await pool.query("select version::int, doc from sync_document where account_id = $1", [account])).rows[0],
    async restore(account, saved) {
      const { version, doc } = saved as { version: number; doc: object }
      await pool.query("update sync_document set version = $2, base = $2, doc = $3, epoch = gen_random_uuid() where account_id = $1", [account, version, JSON.stringify(doc)])
    },
  }),
}
export default doc
