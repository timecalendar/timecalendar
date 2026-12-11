import { afterEach, describe, expect, it } from "vitest"
import {
  PUBLIC_ENV_GLOBAL,
  getPublicEnv,
  publicEnvScript,
  readServerPublicEnv,
} from "./env"

describe("readServerPublicEnv", () => {
  it("reads the deployment's NEXT_PUBLIC_* variables", () => {
    expect(
      readServerPublicEnv({
        NEXT_PUBLIC_BACKEND_URL: "https://api.timecalendar.app",
        NEXT_PUBLIC_FRONTEND_URL: "https://timecalendar.app",
        VITE_BACKEND_URL: "http://ignored",
      }),
    ).toEqual({
      NEXT_PUBLIC_BACKEND_URL: "https://api.timecalendar.app",
      NEXT_PUBLIC_FRONTEND_URL: "https://timecalendar.app",
    })
  })

  it("falls back to the VITE_* names, then to an empty string", () => {
    expect(
      readServerPublicEnv({ VITE_BACKEND_URL: "http://localhost:3000" }),
    ).toEqual({
      NEXT_PUBLIC_BACKEND_URL: "http://localhost:3000",
      NEXT_PUBLIC_FRONTEND_URL: "",
    })
  })
})

describe("publicEnvScript", () => {
  it("assigns the env to the window global as JSON", () => {
    const script = publicEnvScript({
      NEXT_PUBLIC_BACKEND_URL: "https://api.timecalendar.app",
      NEXT_PUBLIC_FRONTEND_URL: "https://timecalendar.app",
    })
    expect(script).toBe(
      `window.${PUBLIC_ENV_GLOBAL}={"NEXT_PUBLIC_BACKEND_URL":"https://api.timecalendar.app","NEXT_PUBLIC_FRONTEND_URL":"https://timecalendar.app"}`,
    )
  })

  it("cannot be broken out of by a value that closes the script element", () => {
    const script = publicEnvScript({
      NEXT_PUBLIC_BACKEND_URL: "</script><script>alert(1)</script>",
      NEXT_PUBLIC_FRONTEND_URL: "\u2028",
    })
    expect(script).not.toContain("<")
    expect(script).not.toContain("\u2028")
    // The escaped JSON still evaluates back to the original values.
    const json = script.slice(script.indexOf("=") + 1)
    expect(JSON.parse(json)).toEqual({
      NEXT_PUBLIC_BACKEND_URL: "</script><script>alert(1)</script>",
      NEXT_PUBLIC_FRONTEND_URL: "\u2028",
    })
  })
})

describe("getPublicEnv in the browser", () => {
  afterEach(() => {
    delete window[PUBLIC_ENV_GLOBAL]
  })

  it("reads the values the root route injected", () => {
    window[PUBLIC_ENV_GLOBAL] = {
      NEXT_PUBLIC_BACKEND_URL: "https://api.timecalendar.app",
    }
    expect(getPublicEnv("NEXT_PUBLIC_BACKEND_URL")).toBe(
      "https://api.timecalendar.app",
    )
    expect(getPublicEnv("NEXT_PUBLIC_FRONTEND_URL")).toBe("")
  })
})
