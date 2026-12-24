import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { getPerson } from "@timecalendar/client-core/sync"

// T57: a stand-in for `GET` and `DELETE /v1/account`, until the real routes
// (T17) answer. It has the shape of the contract and lives in these tests only,
// so no environment can say that an account is deleted when it is not. T57
// replaces it by the real server.

interface Claims {
  iss: string
  sub: string
  exp: number
}

const readClaims = (token: string) =>
  JSON.parse(
    Buffer.from(token.split(".")[1] ?? "", "base64url").toString(),
  ) as Claims

export interface Deletion {
  person: string
  account: string
  /** Who confirmed with Apple. */
  confirmedBy: string | null
}

export async function startAccountRoutes() {
  const accounts = new Map<string, string>()
  const deletions: Deletion[] = []
  const tokens = new Set<string>()
  let received = ""
  let isOffered = true

  const personOf = (token: string) => {
    tokens.add(token)
    const { iss, sub } = readClaims(token)
    return getPerson(iss, sub)
  }

  const answer = async (
    method: string | undefined,
    token: string | undefined,
    readBody: () => Promise<string>,
  ): Promise<[number, unknown]> => {
    // The clock of the web server moves in these tests, and this one does not.
    if (!token || readClaims(token).exp * 1000 < Date.now())
      return [401, { code: "UNAUTHENTICATED" }]
    const person = personOf(token)
    const id = accounts.get(person)
    if (method === "GET")
      return [
        200,
        id
          ? {
              person,
              status: "open",
              account: { id, createdAt: "2027-01-01T00:00:00.000Z" },
            }
          : { person, status: "none", account: null },
      ]
    if (!isOffered) return [503, { code: "NOT_OFFERED" }]
    const request = JSON.parse(await readBody()) as {
      account: string
      appleConfirmation: string | null
    }
    if (!id || request.account !== id) return [409, { code: "OTHER_ACCOUNT" }]
    const { appleConfirmation } = request
    accounts.delete(person)
    deletions.push({
      person,
      account: id,
      confirmedBy: appleConfirmation && personOf(appleConfirmation),
    })
    return [200, { apple: appleConfirmation ? "withdrawn" : "skipped" }]
  }

  const server = createServer((request, response) => {
    const readBody = async () => {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(chunk as Buffer)
      return Buffer.concat(chunks).toString()
    }
    received += JSON.stringify([request.url, request.headers])
    const token = request.headers.authorization?.replace("Bearer ", "")
    void answer(request.method, token, readBody).then(([status, body]) => {
      response.writeHead(status, { "content-type": "application/json" })
      response.end(JSON.stringify(body))
    })
  })
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  )

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    deletions,
    /** Every access token that arrived. */
    tokens,
    /** The address and the headers of every request. */
    received: () => received,
    personOf,
    open: (person: string) => {
      const id = crypto.randomUUID()
      accounts.set(person, id)
      return id
    },
    /** Without it, the account is read and not deleted, as on the server today. */
    offer: (value: boolean) => {
      isOffered = value
    },
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
