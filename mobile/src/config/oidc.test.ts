import fs from "node:fs"
import path from "node:path"

import {
  LOCAL_OIDC_ISSUER,
  OIDC_CLIENT_ID,
  oidcRedirectUri,
  PREPROD_OIDC_ISSUER,
  PRODUCTION_OIDC_ISSUER,
  resolveOidcIssuer,
} from "./oidc"

describe("sign-in settings", () => {
  it("gives each environment its realm, whatever the local setting says", () => {
    const local = "http://localhost:37293/realms/timecalendar-test-1-abc"
    expect(resolveOidcIssuer("production", local)).toBe(PRODUCTION_OIDC_ISSUER)
    expect(resolveOidcIssuer("preprod", local)).toBe(PREPROD_OIDC_ISSUER)
    expect(resolveOidcIssuer("local", local)).toBe(local)
    expect(resolveOidcIssuer("local")).toBe(LOCAL_OIDC_ISSUER)
  })

  it("uses a client and return addresses the local realm knows", () => {
    const realm = JSON.parse(
      fs.readFileSync(
        path.join(
          __dirname,
          "../../../server/keycloak/realm/timecalendar.json",
        ),
        "utf8",
      ),
    ) as { clients: { clientId: string; redirectUris?: string[] }[] }
    const client = realm.clients.find((c) => c.clientId === OIDC_CLIENT_ID)

    expect(client?.redirectUris).toEqual(
      ["", ".dev", ".perf"].map((variant) =>
        oidcRedirectUri(`fr.samuelprak.timecalendar${variant}`),
      ),
    )
  })
})
