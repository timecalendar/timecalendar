---
kind: decision
id: D07
status: approved
traces-to: [P03, P04, P05, P09]
---

# D07: Sign-in through a realm of our own on the Lyro Lab Keycloak, in the system browser

## Context and evidence

The owner chose Google, Apple, and email with a password, through the existing Keycloak. A real
Keycloak 26.8.4 was run to check what it does ([X04](../research/X04-keycloak-spike.md)). Google and
Apple were replaced by stand-ins there: **no real Google or Apple credential has been tried.**

- The shared server runs 26.8.4, which has the fix for CVE-2026-127227, a critical flaw for realms that accept
  outside providers ([V01](../research/V01-coordinator-checks.md)).
- Keycloak has no Apple provider. A public extension adds one, for Keycloak 26.7 and later
  ([R05](../research/R05-auth.md), section 6.2).
- Keycloak ends an unused session after 30 days by default. A student may not open the app from June
  to September. Ordinary sessions also have an absolute limit. Only "offline" sessions, asked with the scope
  `offline_access`, can live without one. They also leave no Keycloak session behind in the browser, which matters on
  a library computer (X04, section 3.3).
- Our ready-made token check accepts an ID token of the web client, and any service token that names
  our API. It needs two more checks (X04, section 3.9).
- An access token keeps working for up to 5 minutes after its account is deleted.
- With the older sign-up form, which asks for a password first, an attacker could register a
  victim's address and take over the account later. Asking for the address first prevents it (X04,
  section 3.4).

## Choice

**One realm per environment, for TimeCalendar only,** created through the existing Terraform module.
The login address is `sso.timecalendar.app`. It can never change once students have signed in.

**Before the first Google or Apple sign-in, the shared server runs 26.8.4 or later.**

| Setting | Value |
| --- | --- |
| Methods | Google, Apple, email with a password |
| Sign-up by email | Address first, password after the link in the email. Link valid 24 hours |
| Asked from the student | Email address only. First and last name are removed from the realm |
| Kind of session | Phone and website always ask for `offline_access` |
| Unused session, phones | Ends after **400 days**: `offline_session_idle_timeout` of the realm. `offline_session_max_lifespan_enabled` is off, so there is no absolute limit |
| Unused session, web | 30 days: `client_offline_session_idle_timeout` of the web client. The limit of 12 hours for an unticked box is ours ([D08](D08-web-session-and-storage.md)) |
| Access token | 5 minutes |
| Refresh token | Changes at each use. The last one may be repeated twice. The app repeats at most twice, and only after a network error |
| Two methods, same address | Never linked by themselves. The student proves the existing account first |
| Languages | French by default, English |

**Phones** open the system browser with the standard authorization code flow and PKCE, as a public
client. The refresh token sits in the system's secure storage, readable after the first unlock, never
copied to another device or to a backup. The access token stays in memory. One module refreshes, one
request at a time. Widgets and notification handlers never refresh. Each sign-in gets an id of its own,
written beside the token and beside the name of the student: these two are in different storages, a full
phone can refuse either write, and a token whose id is not the one of the name is never used.

**On iPhone, secure storage survives an uninstall.** At the first launch of an installation the app
erases any token it finds. The student starts signed out.

**Only Keycloak's `invalid_grant` ends a session.** A 401 from our API starts one refresh. Anything
else means "try later". After `invalid_grant` the device asks our server whether the account was deleted
([D10](D10-privacy-deletion-retention.md)), in order to say the right sentence.

**Signing out the other devices** ends the sessions of the student one by one through Keycloak's administration
routes, and spares the one named in the token of the request. Keycloak's own "log out" would end them all.

**The server** accepts a request when signature, issuer, audience, `typ` = `Bearer`, and `azp` = one of
our two interactive clients are all right. An account is found by issuer and subject, never by email.
The email is read from the token for display.

**Signing in never creates an account on our side.** That takes the explicit call described in
[D04](D04-joining-and-leaving.md).

**Changing account** sends `max_age=0`, never `prompt=login`, because `prompt=login` would travel to
Google and Apple. Google always shows its account chooser.

**Apple's access is withdrawn when an account is deleted.** Apple requires it. The student confirms
once with Apple, which gives Keycloak a fresh Apple token. The server receives this second sign-in beside the present
session, and refuses when the two are not the same person: on a shared tablet, Apple may answer for somebody else.
It then reads the Apple token, withdraws it at Apple, and deletes the account.

This needs `store_token` on the Apple provider, the feature `identity-brokering-api:v2`, and Apple's key on our server.
Keycloak gives the Apple token only to a confidential client that may read this provider and that the student's access token
names in its audience. That client is `account-deletion`, so both interactive clients add it to the audience of every access
token, beside `app`. Our API accepts a token only when `app` is in that list. It checks the token of the second sign-in in the
same way, and reads the Apple token with that one. If the student skips this or it fails, **the account is deleted anyway** and the screen gives Apple's manual steps.

## Options considered

| Option | Why not |
| --- | --- |
| Native Google and Apple sheets in the app | Smoother by one screen. Two more native modules, a token exchange in Keycloak for each provider, and a different flow for email ([R05](../research/R05-auth.md), section 5) |
| Firebase Authentication, Clerk, Auth0 | A new service next to the one the owner chose, some of them paid |
| One realm shared with other Lyro Lab apps | One address book for unrelated apps, and session rules that suit staff, not students |
| 30, 90 or 180 days for phones | Signs students out during the summer |
| 365 days | A student who opens the app only on the first day of each year misses it by a day |
| Email link or code, no password | Easier on paper. The owner asked for a password, and school mail filters open or delay links |
| Link accounts automatically by email | Lets whoever controls an address at one provider into the account of another |
| Keep Apple's token for the life of the account | Reading it after one hour fails with the extension's open bug (issue 126). It would need our own fork of the extension |
| Add the audience `account-deletion` only at the second sign-in, through an optional scope | Protects only when the secret of that client has leaked too, and its holder can already delete any login. One more scope in the realm and the two apps |
| Read the Apple token with version 1 of Keycloak's route and the role `read-token` | Deprecated, and turned off as soon as version 2 is on |
| Never withdraw Apple's access | Breaks a written requirement of Apple |

## Tradeoffs and consequences

- A lost unlocked phone stays signed in for up to 400 days. "Sign out my other devices" and a password
  reset with its box ticked end it, at most 5 minutes later for reads.
- On the page for a new password, the box that signs out the other devices is not ticked. Most students come there because
  they forgot the password, and would be signed out everywhere without having asked. The sentence mentions a stolen phone.
- The shared Keycloak carries one more public app. A peak in September must not slow the others:
  phones refresh only when there is something to sync, with a random delay.
- The Apple extension joins the image used by all Lyro Lab apps, unmodified. If it cannot follow a
  Keycloak version, Apple sign-in is switched off and the upgrade goes on. The provider leaves the realms first, then
  the file leaves the image.
- Ending sessions one by one was read in Keycloak's documentation, not tried. Its ticket proves it on a local server.
- **To prove first on preprod, with real credentials:** Apple sign-in end to end, a hidden Apple
  address receiving our email, and the withdrawal. If Apple sign-in cannot work, the opening is with
  email and password alone.
- If only the withdrawal cannot work, the manual steps remain and the reviewer notes say so.

## Approval

- D07: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve`; mandate: "auto until the roadmap is approved";
  evidence `D07-identity.md` body sha256 `c62dd68c63ca`
- D07, amendment (what reading the Apple token needs, and the check of the second token): approved by advisor (Claude Opus 5.6
  xhigh, task cloud-sync-ops-1-advisor-D07-audience-r1, round 1), 2026-12-24, verdict `approve_with_edits`, all edits applied;
  mandate: "auto until the end"; evidence local commit `6598d4b5` and #743 at `dd0f24df`
