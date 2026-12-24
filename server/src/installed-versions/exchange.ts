import { IncomingHttpHeaders, request as httpRequest } from "http"
import { gunzipSync } from "zlib"

export type RecordedRequest = {
  method: string
  path: string
  headers: Record<string, string>
  body?: unknown
}

export type RecordedAnswer = {
  status: number
  headers: Record<string, string>
  body?: unknown
}

/** An answer of today, with its body as it came. */
export type Answer = RecordedAnswer & { text: string }

/** One request an installed app sent, and the answer it got at that time. */
export type Recording = { request: RecordedRequest; answer: RecordedAnswer }

/** The headers of an answer that at least one app reads. */
const HEADERS_READ = ["content-type", "content-language", "etag"]

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const textOf = (headers: IncomingHttpHeaders, bytes: Buffer) =>
  (headers["content-encoding"] === "gzip" ? gunzipSync(bytes) : bytes).toString(
    "utf8",
  )

export const readAnswer = (
  status: number,
  headers: IncomingHttpHeaders,
  bytes: Buffer,
): RecordedAnswer => {
  const text = textOf(headers, bytes)
  return {
    status,
    headers: Object.fromEntries(
      HEADERS_READ.flatMap((name) =>
        typeof headers[name] === "string" ? [[name, headers[name]]] : [],
      ),
    ),
    ...(text === "" ? {} : { body: parse(text) }),
  }
}

/** Sends exactly the recorded headers and body: no client adds its own. */
export const sendRaw = (
  url: string,
  { method, path, headers }: Omit<RecordedRequest, "body">,
  body: Buffer,
) =>
  new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>(
    (resolve, reject) => {
      const outgoing = httpRequest(
        `${url}${path}`,
        {
          method,
          headers: {
            ...headers,
            ...(body.length > 0 ? { "content-length": body.length } : {}),
          },
        },
        (response) => {
          const chunks: Buffer[] = []
          response.on("data", (chunk: Buffer) => chunks.push(chunk))
          response.on("error", reject)
          response.on("end", () =>
            resolve({
              status: response.statusCode ?? 0,
              headers: response.headers,
              body: Buffer.concat(chunks),
            }),
          )
        },
      )
      outgoing.on("error", reject)
      outgoing.end(body)
    },
  )

export const send = async (
  url: string,
  request: RecordedRequest,
): Promise<Answer> => {
  const body = Buffer.from(
    request.body === undefined ? "" : JSON.stringify(request.body),
  )
  const answer = await sendRaw(url, request, body)
  return {
    ...readAnswer(answer.status, answer.headers, answer.body),
    text: textOf(answer.headers, answer.body),
  }
}
