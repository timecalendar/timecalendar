import { afterEach, describe, expect, it } from "vitest"
import {
  PUBLIC_ENV_GLOBAL,
  getPublicEnv,
  isAccountOffered,
  publicEnvScript,
  readServerPublicEnv,
} from "./env"

describe("readServerPublicEnv", () => {
  it("reads the deployment's VITE_* variables", () => {
    expect(
      readServerPublicEnv({
        VITE_BACKEND_URL: "https://api.timecalendar.app",
        VITE_FRONTEND_URL: "https://timecalendar.app",
        NEXT_PUBLIC_BACKEND_URL: "http://ignored",
        NEXT_PUBLIC_FRONTEND_URL: "http://ignored",
      }),
    ).toEqual({
      VITE_BACKEND_URL: "https://api.timecalendar.app",
      VITE_FRONTEND_URL: "https://timecalendar.app",
    })
  })

  it("falls back to the legacy NEXT_PUBLIC_* names, then to an empty string", () => {
    expect(
      readServerPublicEnv({ NEXT_PUBLIC_BACKEND_URL: "http://localhost:3000" }),
    ).toEqual({
      VITE_BACKEND_URL: "http://localhost:3000",
      VITE_FRONTEND_URL: "",
    })
  })

  it("treats an empty canonical value as unset", () => {
    expect(
      readServerPublicEnv({
        VITE_FRONTEND_URL: "",
        NEXT_PUBLIC_FRONTEND_URL: "https://timecalendar.app",
      }),
    ).toEqual({
      VITE_BACKEND_URL: "",
      VITE_FRONTEND_URL: "https://timecalendar.app",
    })
  })
})

describe("publicEnvScript", () => {
  it("assigns the env to the window global as JSON", () => {
    const script = publicEnvScript({
      VITE_BACKEND_URL: "https://api.timecalendar.app",
      VITE_FRONTEND_URL: "https://timecalendar.app",
    })
    expect(script).toBe(
      `window.${PUBLIC_ENV_GLOBAL}={"VITE_BACKEND_URL":"https://api.timecalendar.app","VITE_FRONTEND_URL":"https://timecalendar.app"}`,
    )
  })

  it("cannot be broken out of by a value that closes the script element", () => {
    const script = publicEnvScript({
      VITE_BACKEND_URL: "</script><script>alert(1)</script>",
      VITE_FRONTEND_URL: "\u2028",
    })
    expect(script).not.toContain("<")
    expect(script).not.toContain("\u2028")
    // The escaped JSON still evaluates back to the original values.
    const json = script.slice(script.indexOf("=") + 1)
    expect(JSON.parse(json)).toEqual({
      VITE_BACKEND_URL: "</script><script>alert(1)</script>",
      VITE_FRONTEND_URL: "\u2028",
    })
  })
})

describe("getPublicEnv in the browser", () => {
  afterEach(() => {
    delete window[PUBLIC_ENV_GLOBAL]
  })

  it("reads the values the root route injected", () => {
    window[PUBLIC_ENV_GLOBAL] = {
      VITE_BACKEND_URL: "https://api.timecalendar.app",
    }
    expect(getPublicEnv("VITE_BACKEND_URL")).toBe(
      "https://api.timecalendar.app",
    )
    expect(getPublicEnv("VITE_FRONTEND_URL")).toBe("")
  })

  it("reads a script injected under the legacy names by an older pod", () => {
    window[PUBLIC_ENV_GLOBAL] = {
      NEXT_PUBLIC_BACKEND_URL: "https://api.timecalendar.app",
      NEXT_PUBLIC_FRONTEND_URL: "https://timecalendar.app",
    }
    expect(getPublicEnv("VITE_BACKEND_URL")).toBe(
      "https://api.timecalendar.app",
    )
    expect(getPublicEnv("VITE_FRONTEND_URL")).toBe("https://timecalendar.app")
  })
})

describe("the sign-in switch", () => {
  afterEach(() => {
    delete window[PUBLIC_ENV_GLOBAL]
  })

  it.each([undefined, "", "off", "true", "1", "ON"])(
    "is off, and leaves the page as it was, for %j",
    (value) => {
      const env = readServerPublicEnv({ VITE_ACCOUNT_SIGN_IN: value })
      expect(publicEnvScript(env)).toBe(
        publicEnvScript(readServerPublicEnv({})),
      )
      window[PUBLIC_ENV_GLOBAL] = env
      expect(isAccountOffered()).toBe(false)
    },
  )

  it("reaches the browser when it is on", () => {
    window[PUBLIC_ENV_GLOBAL] = readServerPublicEnv({
      VITE_ACCOUNT_SIGN_IN: "on",
    })
    expect(isAccountOffered()).toBe(true)
  })
})
