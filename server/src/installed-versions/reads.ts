import { Answer, RecordedAnswer } from "./exchange"

type Text = "text" | "yes or no" | "whole number" | "date"
type OneOf = { oneOf: readonly (string | number)[] }
type Maybe = { maybe: Shape; neverFilled?: boolean }
type Identity = { identity: Text }
type Fields = { fields: { [name: string]: Shape } }

/**
 * What an old app reads in an answer. It holds only what the app reads, so a new
 * field in an answer changes nothing.
 */
export type Shape = Text | OneOf | Maybe | Identity | Fields | readonly [Shape]

export const fields = (of: Fields["fields"]): Fields => ({ fields: of })
export const oneOf = (...values: (string | number)[]): OneOf => ({
  oneOf: values,
})

/**
 * The app works without it (the field is missing or null). It must still be
 * filled where it was filled in the recording: the invented data is the same.
 */
export const maybe = (shape: Shape): Maybe => ({ maybe: shape })

/** Like `maybe`, for a field no recording can show filled. */
export const neverFilled = (shape: Shape): Maybe => ({
  maybe: shape,
  neverFilled: true,
})

/**
 * The app keeps something of its own under this value: notes, a hidden class, an
 * exam mark. Each object of the recording must still be in the answer, with the
 * values of all its identity fields together: the invented data is the same.
 */
export const identity = (text: Text): Identity => ({ identity: text })

export type RouteReads = {
  /** Left out when the app reads nothing in the body. */
  answer?: Shape
  /** The app compares the status itself. Otherwise any 2xx is a success. */
  exactStatus?: boolean
  /** The headers the app reads. */
  headers?: { etag?: "strong"; "content-language"?: "same" }
}

export type InstalledVersion = {
  name: string
  /** Why the app refuses the answer before it reads a field, if it does. */
  refuses?: (route: string, answer: Answer) => string | undefined
  /** Every route the version uses, as `METHOD /path/{parameter}`. */
  routes: { [route: string]: RouteReads }
}

const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/

const kindOf = (value: unknown): string => {
  if (Array.isArray(value)) return "a list"
  if (typeof value === "string") return `the text ${JSON.stringify(value)}`
  if (typeof value === "object") return "an object"
  return `${typeof value} ${JSON.stringify(value)}`
}

const matches = (shape: Text | OneOf, value: unknown): boolean => {
  if (typeof shape === "object") return shape.oneOf.includes(value as string)
  switch (shape) {
    case "text":
      return typeof value === "string"
    case "yes or no":
      return typeof value === "boolean"
    case "whole number":
      return Number.isSafeInteger(value)
    case "date":
      return typeof value === "string" && DATE.test(value)
  }
}

/** Every path a shape can read, with the paths under it. */
export const pathsOf = (shape: Shape, path = ""): string[] => {
  if (typeof shape === "string" || "oneOf" in shape) return [path]
  if ("maybe" in shape)
    return shape.neverFilled ? [] : pathsOf(shape.maybe, path)
  if ("identity" in shape) return [path]
  if ("fields" in shape)
    return [
      path,
      ...Object.entries(shape.fields).flatMap(([name, child]) =>
        pathsOf(child, path === "" ? name : `${path}.${name}`),
      ),
    ]
  return [path, ...pathsOf(shape[0], `${path}[]`)]
}

/** `uid "a", startsAt "2030-09-02T08:00:00.000Z"`, or "" without identity. */
const identityOf = ({ fields: shapes }: Fields, value: object) =>
  Object.entries(shapes)
    .filter(([, shape]) => typeof shape === "object" && "identity" in shape)
    .map(([name]) => {
      const text = (value as Record<string, unknown>)[name]
      // One instant has several forms, and all are the same start for the app.
      const same = matches("date", text)
        ? new Date(text as string).toISOString()
        : text
      return `${name} ${JSON.stringify(same)}`
    })
    .join(", ")

/**
 * Reads a body the way the app does. `seen` holds the paths that had a value,
 * `problems` one sentence for each path the app cannot read, and `identities`
 * the path of each thing the app would find again, by its description.
 */
export const readBody = (shape: Shape, body: unknown) => {
  const seen = new Set<string>()
  const problems = new Map<string, string>()
  const identities = new Map<string, string>()

  const read = (child: Shape, value: unknown, path: string): void => {
    if (typeof child === "object" && "maybe" in child) {
      if (value === undefined || value === null) return
      return read(child.maybe, value, path)
    }
    if (typeof child === "object" && "identity" in child)
      return read(child.identity, value, path)
    const report = (problem: string) => {
      if (!problems.has(path)) problems.set(path, problem)
    }
    if (value === undefined) return report("is missing")
    if (value === null) return report("is null")
    if (typeof child === "string" || "oneOf" in child) {
      if (matches(child, value)) seen.add(path)
      else
        report(
          `is ${kindOf(value)}, the app reads ${typeof child === "string" ? child : `one of ${child.oneOf.join(", ")}`}`,
        )
      return
    }
    if ("fields" in child) {
      if (typeof value !== "object" || Array.isArray(value))
        return report(`is ${kindOf(value)}, the app reads an object`)
      seen.add(path)
      const named = identityOf(child, value)
      if (named) identities.set(`${path || "the answer"} with ${named}`, path)
      for (const [name, field] of Object.entries(child.fields))
        read(
          field,
          (value as Record<string, unknown>)[name],
          path === "" ? name : `${path}.${name}`,
        )
      return
    }
    if (!Array.isArray(value))
      return report(`is ${kindOf(value)}, the app reads a list`)
    seen.add(path)
    for (const item of value) read(child[0], item, `${path}[]`)
  }

  read(shape, body, "")
  return { seen, problems, identities }
}

const isUnder = (parent: string, path: string) =>
  parent === "" ||
  path === parent ||
  path.startsWith(`${parent}.`) ||
  path.startsWith(`${parent}[]`)

const isSuccess = (status: number) => status >= 200 && status < 300
const isJson = (answer: RecordedAnswer) =>
  /^application\/json\b/.test(answer.headers["content-type"] ?? "")

/**
 * What the app that made the recording cannot do any more with the answer of
 * today. Each line names the field. An empty list means that nothing changed for
 * the app.
 */
export const judge = (
  reads: RouteReads,
  recorded: RecordedAnswer,
  current: RecordedAnswer,
): string[] => {
  const sameStatus =
    reads.exactStatus || !isSuccess(recorded.status)
      ? current.status === recorded.status
      : isSuccess(current.status)
  if (!sameStatus)
    return [
      `the status is ${current.status}, it was ${recorded.status}. Answer: ${JSON.stringify(current.body)}`,
    ]

  const lines: string[] = []
  if (reads.headers?.etag && !/^"[^"]+"$/.test(current.headers["etag"] ?? ""))
    lines.push("the header ETag is missing or weak")
  if (
    reads.headers?.["content-language"] &&
    current.headers["content-language"] !== recorded.headers["content-language"]
  )
    lines.push(
      `the header Content-Language is ${current.headers["content-language"]}, it was ${recorded.headers["content-language"]}`,
    )

  if (!reads.answer || !isSuccess(recorded.status)) return lines
  if (!isJson(current))
    return [...lines, "the answer is not JSON (header Content-Type)"]

  const before = readBody(reads.answer, recorded.body)
  const now = readBody(reads.answer, current.body)
  for (const [path, problem] of now.problems)
    lines.push(`${path || "the answer"} ${problem}`)

  // A path under one that is already reported says nothing new.
  const reported = [...now.problems.keys()]
  for (const path of before.seen) {
    if (now.seen.has(path)) continue
    if (reported.some((parent) => isUnder(parent, path))) continue
    reported.push(path)
    lines.push(`${path} is not filled any more, the recording has a value`)
  }
  for (const [thing, path] of before.identities) {
    if (now.identities.has(thing)) continue
    if (reported.some((parent) => isUnder(parent, path))) continue
    lines.push(`${thing} is not in the answer any more`)
  }
  return lines
}

/** The entry of `routes` a request belongs to. */
export const routeOf = (
  version: InstalledVersion,
  request: { method: string; path: string },
): string | undefined => {
  const path = request.path.split("?")[0]
  return Object.keys(version.routes).find((route) => {
    const [method, template] = route.split(" ")
    const pattern = template.replace(/\{\w+\}/g, "[^/]+")
    return method === request.method && new RegExp(`^${pattern}$`).test(path)
  })
}
