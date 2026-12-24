import { describe, expect, it } from "vitest"
import { readOidcEnv } from "./oidc-env"

describe("readOidcEnv", () => {
  it("reads the issuer and the client", () => {
    expect(
      readOidcEnv({
        OIDC_ISSUER: "https://sso.timecalendar.app/realms/timecalendarpreprod",
        OIDC_CLIENT_ID: "app",
      }),
    ).toEqual({
      issuer: "https://sso.timecalendar.app/realms/timecalendarpreprod",
      clientId: "app",
    })
  })

  it.each([
    {},
    { OIDC_ISSUER: "https://sso.timecalendar.app/realms/timecalendarpreprod" },
    { OIDC_ISSUER: "", OIDC_CLIENT_ID: "app" },
  ])("is null when a setting is missing: %o", (source) => {
    expect(readOidcEnv(source)).toBeNull()
  })
})
