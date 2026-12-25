import { act } from "@testing-library/react-native"

// The login server and the secure storage of a phone, in memory. A test file gives the
// storage in place of the native module:
//
//     jest.mock("expo-secure-store", () =>
//       jest.requireActual("@/test-support/login-server").secureStoreMock)

export const secureItems = new Map<string, string>()

const broken = new Set<"read" | "write">()

/** The storage refuses, as a locked keychain does. */
export const breakSecureStore = (what: "read" | "write") => broken.add(what)

export const repairSecureStore = () => broken.clear()

const use = (what: "read" | "write") =>
  broken.has(what)
    ? Promise.reject(new Error(`Secure storage: ${what} refused`))
    : Promise.resolve()

export const secureStoreMock = {
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 7,
  getItemAsync: jest.fn((key: string) =>
    use("read").then(() => secureItems.get(key) ?? null),
  ),
  setItemAsync: jest.fn(
    (key: string, value: string, _options?: object): Promise<void> =>
      use("write").then(() => void secureItems.set(key, value)),
  ),
  deleteItemAsync: jest.fn((key: string): Promise<void> =>
    use("write").then(() => void secureItems.delete(key)),
  ),
}

type Answer = { status: number; body: unknown }

/** What `fetch` received: an address and its form. */
export type Asked = { url: string; form: Record<string, string> }

export const asked: Asked[] = []

/** The next answers, in order. `null` is a connection that gives no answer. */
const answers: (Answer | null)[] = []

export const answerNext = (...next: (Answer | null)[]) =>
  void answers.push(...next)

export const refreshed = (refreshToken: string, accessToken = "access") => ({
  status: 200,
  body: {
    access_token: `${accessToken} of ${refreshToken}`,
    refresh_token: refreshToken,
    expires_in: 300,
  },
})

export const refusal = (error: string, status = 400) => ({
  status,
  body: { error, error_description: "never to be logged" },
})

const readForm = (body: unknown): Record<string, string> =>
  Object.fromEntries(new URLSearchParams(typeof body === "string" ? body : ""))

export const fetchMock = jest.fn(
  (url: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(url), form: readForm(init?.body) })
    const answer = answers.shift()
    if (!answer) return Promise.reject(new TypeError("Network request failed"))
    const text =
      typeof answer.body === "string"
        ? answer.body
        : JSON.stringify(answer.body)
    return Promise.resolve({
      status: answer.status,
      text: () => Promise.resolve(text),
    } as Response)
  },
)

export function resetLoginServer(): void {
  secureItems.clear()
  repairSecureStore()
  asked.length = 0
  answers.length = 0
}

/** Lets the promises under way end, and moves the clock. */
export const pass = (ms = 0) => act(() => jest.advanceTimersByTimeAsync(ms))

const OUTPUT = ["log", "info", "warn", "error"] as const

let reports: readonly jest.Mock[] = []

/** Records the console and the crash reporter, from here to `checkLogs`. */
export function recordLogs(...crashReporter: readonly unknown[]): void {
  for (const name of OUTPUT) jest.spyOn(console, name).mockClear()
  reports = crashReporter as readonly jest.Mock[]
  for (const report of reports) report.mockClear()
}

/** Fails the test when a log has a secret of the test in it. */
export function checkLogs(secrets: RegExp): void {
  const calls = [
    ...OUTPUT.flatMap((name) => jest.mocked(console[name]).mock.calls),
    ...reports.flatMap((report) => report.mock.calls),
  ]
  const text = calls
    .flat()
    .map((value: unknown) =>
      value instanceof Error
        ? `${value.name} ${value.message}`
        : JSON.stringify(value),
    )
    .join("\n")
  if (secrets.test(text)) throw new Error("A secret was logged")
}
