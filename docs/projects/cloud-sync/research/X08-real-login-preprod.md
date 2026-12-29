# X08. The real login on preprod

Closed on 2026-12-29, on the realm `timecalendarpreprod` of the real login server. This is the note that "Setup before delivery"
asks for. The checks with Google, Apple and mail are in [setup.md](../delivery/setup.md#tried-for-real), and all passed.

## A session ends at its idle limit

The limits of the realm and of the real clients did not move, because that would have signed testers out. A temporary public client
had a limit of 180 seconds, and is removed. An email test student signed in twice through the real login page, with
`offline_access`. **OBSERVED:**

| Time after the sign-in | Session | Answer |
| --- | --- | --- |
| 0 s | both | `refresh_expires_in` is 180 |
| 100, 200 and 300 s | A, refreshed each time | 200, and 180 seconds again |
| 195 s | B, never used | 400 `invalid_grant`, "Token is not active" |
| 301 s | A, after its token is revoked | 400 `invalid_grant`, "Offline user session not found" |

So a use restarts the clock, an unused session ends without a grace period, and signing out ends it at once: the same as in
[X04](X04-keycloak-spike.md) on a local server.

**Not tested:** the real limits themselves, 400 days for the phone and 30 days for the website, and what the app shows when its
session ends this way.
