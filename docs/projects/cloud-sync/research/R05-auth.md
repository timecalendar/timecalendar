# R05. Identity and sessions

Research lens: how a student signs in, stays signed in, signs out and deletes the account.
Date: 2026-12-23. Every web source below was checked on that date.

Repositories read (read-only): platform `2cf5aa4b` (re-read, first pass at `add5840e`), the sister app
`a1c45310c`, quest `24f0de63`, nest-shared `7cbc041`, tasks, TimeCalendar `02f4ed27`.
Paths are relative to the repository named in front of them. No prefix means TimeCalendar.

Labels: **OBSERVED** = read in code or in an official source. **INFER** = my reasoning, not
proven. **NOT CHECKED** = say so before relying on it.

---

## 1. Summary (10 lines)

1. Use Keycloak's hosted login page in the system browser sheet, for Google, Apple and email plus password, on iOS, Android and web.
2. Native Google and Apple sheets are out: no supported Keycloak 26.8 feature turns them into a session that lasts.
3. The sister app already ships this flow on our Expo SDK. Copy its token code, but not its "session ended, delete local data" rule.
4. Three platform changes come first: Keycloak 26.8.4 or later, an Apple provider extension, and a TimeCalendar theme. All three touch the instance every sister app shares.
5. The default 30-day limit on unused sessions would sign students out every summer. Set the realm to 365 days.
6. Turn refresh token rotation on with a reuse allowance of 2, and allow only one refresh at a time on each device.
7. An expired or refused session only pauses sync. It never deletes data, never blocks a screen and never sends a notification.
8. The web app keeps tokens on its server behind an httpOnly cookie. This would be the first lyrolab web app to do so.
9. Deleting an account must also revoke Apple's token, and the Apple extension has an open bug there. Budget for a small patch.
10. Choose the login domain (`sso.timecalendar.app`) before the first user. Changing it later changes every user's identity key.

---

## 2. Recommendations, ranked by confidence

### Very high confidence

**R1. One sign-in path everywhere: authorization code with PKCE in the system browser.**
Mobile uses `expo-auth-session` with `ASWebAuthenticationSession` on iOS and Custom Tabs on
Android. Web uses the same realm with a server-side client. Section 5 compares the options.

**R2. Upgrade the shared Keycloak to 26.8.4 or later before turning on any social login.**
The deployed 26.8.2 has a published account takeover bug in the post-broker login step
(CVE-2026-127227), fixed after 26.8.2. It is a patch upgrade inside the same minor version.

**R3. Set the realm's offline session idle time to 365 days, with no absolute maximum.**
This must be the realm setting. A client setting can only make it shorter.

**R4. A dead session never touches local data.**
Only `invalid_grant`, `invalid_client` and `unauthorized_client` end a session. Timeouts,
5xx answers and airplane mode do not. Ending a session means "sync is paused, sign in again".

**R5. Pick `sso.timecalendar.app` before the first account exists.**
The server stores `(issuer, sub)` as the user key and the issuer contains the domain. The sister app's
runbook shows what a later move costs.

**R6. Make first and last name disappear from sign-up.**
The shared module requires both today. Apple sends the name only once, and only if the user
agrees. TimeCalendar has no use for either name.

**R7. Never link accounts automatically by email.** Keep Keycloak's default "confirm, then
prove you own it" flow.

**R8. Do not store Google tokens.** The Terraform provider stores them by default and the
shared module does not turn that off. App Store guideline 5.1.1(v) says not to.

### High confidence

**R9. Turn on refresh token rotation with `refresh_token_max_reuse = 2`.**
RFC 9700 requires rotation or key-bound tokens for public clients. The sister app chose rotation off
because its realm also serves other client types. Our realm has no such constraint. The
allowance covers lost responses on a train; it does not cover two refreshes at once (section 8.3).

**R10. On iOS, use a non-ephemeral browser session.** The sister app uses an ephemeral one. That is
right for a password login and wrong for Google, because the user would retype email, password
and second factor every time.

**R11. Web session on the server behind an httpOnly cookie.** RFC 10017 recommends this pattern
for apps that handle personal data. TimeCalendar's web app already calls the API only from
server functions, so it fits with little change.

**R12. Add a reverse-domain redirect scheme,** `fr.samuelprak.timecalendar://oauth/callback`.
RFC 8252 says the scheme MUST be based on a domain you control. `timecalendar://` is not.

**R13. Guard only the new account and sync controllers.** Every anonymous endpoint stays
exactly as it is. No global guard, so no risk of locking out students without an account.

### Medium confidence

**R14. One "Sign in" button in the app, which opens the hosted page with the three choices.**
One code path, no provider branding rules inside the app, and a provider can be added without
a store release. Cost: one extra tap. `kc_idp_hint` can add direct buttons later.

**R15. For Apple revocation, patch the extension, enable the Identity Brokering API V2, and
revoke from the TimeCalendar backend.** If a token is missing, delete anyway and show Apple's
manual instructions. Section 9.3 lists the alternatives.

**R16. Handle "verify your email" on phones as its own design task.** On iPhone the link will
usually open outside the sign-in sheet and Keycloak then deletes the original sign-in. Section 7.3.

### Lower confidence

**R17. Ship all three methods together on day one.** Google on iOS triggers guideline 4.8, so
Google needs Apple. If scope must shrink, cut Google and Apple together and launch with email
and password only. Do not ship Google alone.

---

## 3. What exists today

### 3.1 The shared Keycloak (platform repo) OBSERVED

| Item | State | Source |
| --- | --- | --- |
| Address | `sso.lyrolab.fr`, plus extra hosts for some sister apps, each limited to its own realms | platform `kubernetes/clusters/do-fra1-cluster01/20-apps/lyrolab-keycloak/values.yaml:1` |
| Version | 26.8.2, custom image pinned by commit | same file, `image.tag`; Dockerfile in the `lyrolab/keycloak` repo |
| Size | 2 replicas, 500m CPU and 768Mi each | same file |
| Themes in the image | One per sister app. No TimeCalendar theme | keycloak repo Dockerfile at the pinned commit |
| Extensions | None. No Apple provider | same |
| Preview features | None enabled, no `--features` at build time | same |
| Users of the instance | The sister apps, staff, `master` | platform `docs/runbooks/lyrolab-keycloak-upgrade.md` |
| Realm changes | Applied automatically on every push to `main` | same runbook, line 17 |
| Terraform provider | Our own build `5.10.1-lyrolab.1`, based on upstream v5.10.0 | platform `terraform/providers/keycloak/README.md` |

Consequences for us:

- A Keycloak build option (a feature flag, a new jar) means a new shared image. It rolls out to
  every sister app, including those with customers.
- A change to the shared `app-realm` module re-plans every realm. New inputs need defaults that
  leave the others unchanged.
- "Merge" means "apply". Review the plan before merging, not after.

### 3.2 The `app-realm` module OBSERVED

Files: platform `terraform/modules/providers/keycloak/app-realm/main.tf` and `variables.tf`.

| Setting | Value today | Fine for TimeCalendar? |
| --- | --- | --- |
| Duplicate emails | forbidden (`main.tf:12`) | Yes |
| Password policy | 12 characters, not username, not email (`main.tf:21`) | Yes |
| Access token | 5 minutes | Yes |
| Browser session | 30 min idle, 10 h max; with "remember me" 7 days and 30 days | Yes, keep short. Long sessions live elsewhere |
| Languages | en and fr, **default hardcoded to `en`** (`main.tf:33-35`) | **No**, needs an input |
| Offline session times | not set, so Keycloak's 30-day default | **No**, needs an input |
| Refresh token rotation | not set, so off | **No**, needs an input |
| First and last name | **required** (`variables.tf:155-168`) | **No**, override the list |
| `app` client | always `PUBLIC` (`main.tf:127`) | **No** for the web server session |
| Google provider | input exists (`main.tf:147`), **no realm uses it** | Untested, and stores tokens by default |
| Apple provider | none | **No**, needs an input |
| Update email action | enabled (`main.tf:80`) | Yes |
| Account deletion client | optional, service account with `manage-users` (`main.tf:167-204`) | Yes, turn on |
| Public URL | optional `frontend_url` (`variables.tf:22`) | Yes, use it |
| Outgoing email | Mailpit for preprod, Amazon SES for production | Yes, with our own sender domain |

### 3.3 Account deletion today OBSERVED

Quest is the model to copy, in quest `packages/backend/src/accounts/`:

- `me.controller.ts`: `GET /me` and `DELETE /me`. Deletion answers 204, 401 or 503 ("retry is safe").
- `account-deletion.service.ts`: deletes the local rows in a transaction, calls Keycloak, and
  commits only once Keycloak confirmed. "User not found" in Keycloak counts as success.
- `app-user.entity.ts`: unique on issuer plus subject, with nullable email and name.

It uses `@lyrolab/nest-shared/keycloak-admin`, which already offers `getUser`, `updateUser`,
`logoutUser`, `executeActionsEmail`, `listCredentials`, `deleteUser` and a test stub.

The secret reaches the backend through platform
`.github/workflows/prepare-quest-account-deletion.yml`. TimeCalendar is not in its app list
yet and must be added.

### 3.4 How sibling apps use tokens OBSERVED

| App | Client | Where tokens live |
| --- | --- | --- |
| The sister apps on the web | browser, `oidc-client-ts` | In the browser |
| The sister app on mobile | public client | Refresh token in secure storage, access token in memory |
| mobile-shared | no sign-in code at all | n/a |

There is no server-side web session anywhere in the family. TimeCalendar would be the first.

### 3.5 TimeCalendar today OBSERVED

- No user accounts on the server. The only guard compares the bearer to one shared token
  (`server/src/modules/shared/guards/auth.guard.ts:23`).
- `@lyrolab/nest-shared ^2.13.1` is already a dependency (`server/package.json:54`), so the JWT
  strategy and the admin client are available without a new package.
- Mobile has `expo-web-browser` and `expo-crypto`. It lacks `expo-secure-store` and
  `expo-auth-session` (`mobile/package.json`).
- The runtime version follows the native fingerprint (`mobile/app.config.ts:189`), so adding
  those modules needs a store release. It cannot ship over the air.
- URL schemes are `timecalendar`, `timecalendar-dev`, `timecalendar-perf`
  (`mobile/app.config.ts:179`). Preview and production share one bundle id.
- Android backup is on with an allowlist (`mobile/app.config.ts:252`,
  `mobile/plugins/with-android-backup.js`). iOS relies on iCloud device backup.
- The privacy manifest says "There is no user account, so nothing is linked to an identity"
  and sets `Linked: false` (`mobile/app.config.ts:64-67, 87`). This becomes false for signed-in users.
- The web app calls the API through server functions
  (`web/src/modules/calendar/data/calendarServerFns.ts`). It has no cookies and no `web/src/start.ts`.
- `worker.config.mjs` starts no Keycloak.

---

## 4. What we can reuse

| Piece | From | Reuse | Change needed |
| --- | --- | --- | --- |
| Browser sign-in, code exchange, refresh, revoke | the sister app `packages/mobile/src/features/auth/session/oidc.ts` | Copy | Drop `organization:*`. `preferEphemeralSession: false` (line 85). Revisit `Prompt.Login` (line 82), see 6.4 |
| Token state machine | the sister app `.../models/tokenModel.ts` and its spec | Copy as is | None. One refresh at a time, the new token is stored before use, already correct with rotation |
| Which errors end a session | the sister app `.../models/oidcErrors.ts` | Copy as is | None |
| Ending the old browser session | the sister app `.../models/browserSession.ts` | Copy | Use on iOS too, since our iOS session shares cookies |
| Redirect handling | the sister app `.../models/authRedirect.ts` | Copy | None |
| Retry once after a 401 | the sister app `packages/mobile/src/lib/api/authInterceptor.ts` | Copy | Only on sync and account calls |
| Secure storage settings | the sister app `packages/mobile/src/lib/storage/secureStore.ts:5` | Copy | None (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) |
| Session controller, account registry | the sister app `.../session/sessionController.ts` | **Do not copy** | Handles 5 accounts, and `onEnded` (line 605) calls `#removeAccount` (line 484), which destroys local data |
| Mobile client in Terraform | platform `terraform/envs/keycloak-lyrolab/<sister-app>.tf:1391-1455` | Copy | Redirect URIs, idle time |
| Refusing unused grant types | platform `<sister-app>.tf:1064` | Copy | Rename |
| Names hidden from sign-up | platform `terraform/envs/keycloak-lyrolab/tasks.tf:76-95` (admin only) | Copy | None |
| JWT check | nest-shared `src/auth` | Use | `AuthUser.name` is `preferred_username` (`jwt.strategy.ts:71`), not a display name. Read `claims` |
| Create the user row on first call | nest-shared `createUserProvisioningGuard` | Use | Must refuse deleted accounts, see 9.4 |
| `GET /me`, `DELETE /me` | quest `packages/backend/src/accounts/` | Copy | Add Apple revocation |
| "Recent sign-in" check | the sister app `packages/backend/src/modules/auth/recent-sign-in.ts` | Optional | Not needed in version 1 |
| Login and email theme | the sister app `packages/keycloak-theme` | Copy the structure | New brand. `ProviderIcon` has Google, GitHub, Microsoft and GitLab but **no Apple** |
| Sender domain | platform `terraform/modules/ses-domain` | Use | Add one SPF record, see 10.3 |
| Login host | platform `terraform/envs/infra/<sister-app>-dns.tf:53` | Copy | `sso.timecalendar.app` |
| Local realm import | tasks `docker-compose.yml` and `keycloak/realm-export.json` | Copy | Adapt to one realm per checkout |

**A correction for whoever reads the nest-shared docs.** The README says the JWT guard is
"applied globally". The module only provides and exports the guard. Each app registers it. So
TimeCalendar can apply it to the new controllers only (R13).

**Later:** the sister app's token model is generic. Once two apps use it, it belongs in
`mobile-shared`. Do not make that extraction a prerequisite.

---

## 5. Browser flow or native sheets

### 5.1 What the deployed Keycloak supports OBSERVED

Source: Keycloak 26.8.2,
<https://github.com/keycloak/keycloak/blob/26.8.2/common/src/main/java/org/keycloak/common/Profile.java>

| Feature | Support level | On in our image? | Good for native sheets? |
| --- | --- | --- | --- |
| Authorization code with PKCE | Supported | Yes | n/a, this is the browser flow |
| JWT authorization grant | **Supported**, since 26.6 | Yes | **No**, see below |
| Standard token exchange V2 | **Supported** | Yes | **No**, only accepts tokens from the same realm |
| Legacy token exchange V1 | **Preview and deprecated** | No | It could, with serious limits |
| Experimental external-to-internal V2 | **Removed in 26.7** | No | No |

**JWT authorization grant.** It looks like the modern answer. It is not, for five reasons read in
`JWTAuthorizationGrantType.java` and
<https://www.keycloak.org/securing-apps/jwt-authorization-grant>:

1. Confidential clients only. A phone app cannot keep a secret, so our backend would have to proxy it.
2. It never issues a refresh token.
3. The session is always transient.
4. The user must already exist and already be linked. A first sign-in fails with "User not found".
5. It covers OIDC, Keycloak OIDC, JWT and Google providers. The Apple extension is not one of them.

**Legacy token exchange V1.** It can create users and sessions. The guide
(<https://www.keycloak.org/securing-apps/token-exchange>) calls it deprecated and says it will
be removed. It does not validate the token's audience, and it refuses when an unlinked user has
the same email.

### 5.2 Comparison

| Criterion | System browser sheet | Native sheet, then Keycloak | Native sheet, then our own sessions |
| --- | --- | --- | --- |
| Lasting session on a public client | Yes | Not with supported features | Yes, but we write an auth server |
| Google, Apple and email in one flow | Yes | No, email still needs the browser | No |
| First sign-in creates the user | Yes | No | We build it |
| Safe linking of an existing email | Built in | No | We build it |
| Works on web too | Yes | No | No |
| Extra native modules | `expo-auth-session`, `expo-secure-store` | plus Apple and Google modules | plus Apple and Google modules |
| Feel | One system sheet and an iOS consent alert | Best | Best |
| Code already written | The sister app | None | None |

The native route wins on feel only. Sign-in is optional here and happens about once per device.
A slightly nicer sheet does not pay for an authentication server.

Standards agree. RFC 8252 requires an external user agent for native apps
(<https://www.rfc-editor.org/rfc/rfc8252>). Google refuses embedded web views
(<https://developers.google.com/identity/protocols/oauth2/policies>). Apple says that sending
users to the default browser app to sign in is a poor experience
(<https://developer.apple.com/support/offering-account-deletion-in-your-app/>), so use the
in-app authentication sheet and not `Linking.openURL`.

### 5.3 The exact flow, mobile

1. Settings, "Account and sync", "Sign in". Nothing else in the app mentions accounts.
2. The app opens the hosted page with: `client_id=timecalendar-mobile`, PKCE S256, scopes
   `openid email offline_access`, `ui_locales` set to the app language.
3. The student picks Google, Apple or email.
4. Keycloak redirects to `fr.samuelprak.timecalendar://oauth/callback`.
5. The app exchanges the code, stores the refresh token in secure storage, and keeps the access
   token in memory only.
6. The app calls `GET /me`. The server creates the user row.
7. The sync design decides what happens to the data already on the phone (other researchers).

Settings to get right:

- **iOS: `preferEphemeralSession: false`.** iOS then shows a system alert, "TimeCalendar wants
  to use timecalendar.app to sign in". This is a good reason not to use `lyrolab.fr`: a student
  who does not know Lyro Lab would see a stranger's name. The option exists on iOS only
  (<https://docs.expo.dev/versions/latest/sdk/webbrowser/>).
- **Android** always shares the browser's cookies. Nothing to choose.
- **Keep `timecalendar://` for existing deep links** and add the new scheme next to it.
- **INFER, needs a device check:** Apple shows its native Face ID sheet when its page opens inside
  the iOS authentication session. If true, Apple sign-in feels native for free.

---

## 6. Google and Apple as identity providers

### 6.1 Google

Keycloak has a built-in provider. Settings that matter:

| Setting | Value | Why |
| --- | --- | --- |
| `store_token` | `false` | The provider's default is `true`. Guideline 5.1.1(v): "An app may not store credentials or tokens to social networks off of the device" |
| `trust_email` | `true` | Google's `email_verified` claim still wins when present |
| `sync_mode` | `IMPORT` | A Google profile change does not overwrite ours |
| `default_scopes` | `openid email` | We do not need the profile. Less data to declare |
| `extra_config.prompt` | `select_account` | Lets people with several Google accounts choose |

`prompt` goes through `extra_config`. I read the provider's validation code: it accepts the key.
It refuses `uiLocales` for Google, because that key exists for other providers. Google follows
the browser language, so nothing is lost.

### 6.2 Apple needs an extension OBSERVED

Keycloak has no Apple provider. The generic OIDC provider cannot replace it: Apple requires
`response_mode=form_post` when you ask for name or email, and Keycloak's generic callback only
accepts GET (`OIDCIdentityProvider.java:424`, `AbstractOAuth2IdentityProvider.java:774`).

The usual answer is
<https://github.com/klausbetz/apple-identity-provider-keycloak>: Apache-2.0, 308 stars, version
1.18.0 released 2026-11-27, for Keycloak 26.7 and later.

- **Client secret.** Apple wants a signed JWT that lasts at most six months. The extension takes
  the raw `.p8` key and signs a new one when needed. **Nobody has to rotate anything.**
- **Key format.** The parser removes the header, spaces and literal `\n`, not real line breaks.
  Issue 115 shows people hitting "invalid_client" because of this. Store the key on one line.
- **Name.** Apple sends it once, at the very first authorization. We ignore it (R6).
- **Email.** It can be a private relay address.

**A Terraform trap.** The generic Terraform resource sends `openid` as the default scope. The
extension's own default is `name%20email`. If we forget to set `default_scopes`, Apple never
sends the email, and sign-up asks the student to type one.

**Open bug that affects us.** Issue 126, opened 2026-12-18 on exactly 26.8.2 with 1.18.0: once
Apple's stored access token is an hour old, reading it through Keycloak fails with a 502,
because the refresh request is sent with the raw key instead of a signed secret. I confirmed the
cause in Keycloak's `AbstractOAuth2IdentityProvider.retrieveToken` and in the extension source.
This matters for account deletion only (section 9.3). The fix is one overridden method. The
maintainer has said a pull request is welcome.

### 6.3 Private relay and email delivery

Source:
<https://developer.apple.com/documentation/signinwithapple/communicating-using-the-private-email-relay-service>
and <https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service/>

- Every sending domain **and subdomain** must be registered. Registering the parent is not enough.
- The registered domain needs an SPF TXT record.
- Mail passes if SPF aligns exactly, or if the DKIM domain matches the From domain exactly.
- 100 emails per day per relay address. Unregistered senders bounce.

Our SES module signs DKIM with the From domain, so DKIM passes. But it puts the SPF record only
on `bounce.<domain>` (platform `terraform/modules/ses-domain/main.tf:64`), so the registration
check would find no SPF on `mail.timecalendar.app`. **Add one TXT record** (section 10.3).

If we forget the registration, hidden-email users silently never receive any mail from us.

### 6.4 `prompt=login` would travel to Google and Apple

The sister app sends `prompt=login` to force the login page. Keycloak forwards the client's `prompt` to
the social provider unless the provider has its own (`AbstractOAuth2IdentityProvider.java:581-597`).

- Google: our `select_account` wins. Fine.
- Apple: it would receive `prompt=login`. **NOT CHECKED** how Apple reacts.

Option to test: send `max_age=0` instead. Keycloak then also asks for a new sign-in
(`OIDCLoginProtocol.requireReauthentication`), and it does not forward `max_age` unless told to.
The sister app's "end the previous browser session first" step stays useful, because with a live Keycloak
cookie the page offers the previous user rather than a blank form.

---

## 7. Email accounts, linking and names

### 7.1 Settings

| Setting | Value |
| --- | --- |
| Email used as username | yes. No username field at all |
| Verify email | yes |
| Password reset | yes, already on |
| Password policy | module default, 12 characters |
| First name, last name | admin-only and optional, so hidden (Tasks pattern) |

### 7.2 Same person, several sign-in methods

| Situation | What Keycloak does | Verdict |
| --- | --- | --- |
| Has email account, then uses Google with the same address | "Account exists", then confirm, then prove it with the password or an emailed link | Good |
| Has Google, then registers with the same email and a password | "Email already exists" | Good, but the message must say "you may have used Google" |
| Has Google only, wants a password | "Forgot password" creates one | Good |
| Google, then Apple with the real email | Same as the first line | Good |
| Google, then Apple with **Hide My Email** | Relay address matches nothing. **Second account, looks empty** | The case to design for |
| Changes their Google address | Same Google id, still the same account | Good |
| Loses a university Google account after graduating | Cannot sign in, and cannot receive the reset email | Partly covered, see below |

**Hide My Email after another method.** Three defences:

1. The account screen shows which method and address you signed in with.
2. "Add another sign-in method" in the account screen uses Keycloak's supported action
   `kc_action=idp_link:apple`
   (<https://www.keycloak.org/docs/latest/server_development/#_client-initiated-account-linking>).
   The user needs the `manage-account-links` role, and **the client needs that role in its
   scope**. If either is missing, the source ignores the request without any error
   (`IdpLinkAction.java`).
3. Local data makes the repair cheap: sign out, keep the data on the phone, sign in to the right
   account. The sync design should support "local data meets a non-empty account" for exactly
   this case.

**University addresses (INFER).** Our users are students, and a university mailbox closes after
the degree. Show "Change email" and "Add a password" in the account screen, through the built-in
actions `UPDATE_EMAIL` and `UPDATE_PASSWORD`. Do not nag about it.

**Security of linking.** The known attack: someone registers your address with their own password
and waits for you to sign in with Google. Two protections close it. Email verification is on, so
their account never becomes usable. And since 26.8.0 Keycloak no longer marks an email verified
because of another flow. Keep both. Never use the `idp-auto-link` step: Keycloak's own docs warn
about it. A Keycloak workflow can also delete accounts that never verified (supported in 26.8,
and `keycloak_workflow` exists in our provider).

### 7.3 Email verification on a phone OBSERVED in source, INFER for the experience

This is the weakest part of the hosted flow, and nobody in the family has hit it: the sister app's mobile app
users are invited, not self-registered.

What `VerifyEmailActionTokenHandler.java` does when the link opens in a **different** browser
from the one that started:

1. It shows a page asking to confirm the address.
2. After the tap, it marks the email as verified and **deletes the original sign-in session**.
3. It shows "Your email has been verified", and does not send the user back to the app.

On iPhone, the sheet does not normally share its short-lived cookies with Safari. So the student
returns to the app, finds a dead page, and must start again. On Android, the Custom Tab shares
cookies with the default browser, so the flow should continue, if the mail app opens links there.

Proposed handling:

- In our theme, the final page gets a button "Back to TimeCalendar" (a deep link).
- The app receives it, closes the old sheet, and reopens sign-in with `login_hint=<email>`. iOS
  offers the saved password, so this is one tap and Face ID.
- The "check your inbox" page says in plain words: "Tap the link, then come back here."

A six-digit code would be better. **NOT CHECKED** whether a maintained extension exists. Put
Google and Apple above the email form, since they skip this step entirely.

### 7.4 Password reset

Works out of the box with SES. The same browser problem exists but hurts less, because the user
ends up with a new password and signs in normally.

"Sign out other sessions" on the reset page does end offline sessions too. I checked
`AuthenticatorUtil.logoutOtherSessions` in 26.8.2: it removes offline sessions unless a
deprecated feature is enabled. So a stolen phone is handled by resetting the password.

---

## 8. Mobile sessions

### 8.1 Offline tokens or long browser sessions

| | Offline token | Very long browser session |
| --- | --- | --- |
| Survives Keycloak restarts | Yes | Yes (persistent sessions are on by default) |
| Independent of the browser cookie | Yes | No |
| Length can differ from the web | Yes | No, one realm value |
| Side effect | Survives a Keycloak logout, so we must revoke it ourselves | A year-long cookie in the student's browser, also on a library computer |

**Choice: offline tokens for mobile, short browser sessions.** Same as the sister app.

### 8.2 How long: the summer problem

Keycloak ends an offline session after 30 days without use. The sister app keeps that number, for staff
who work every week. A student may not open a timetable app from June to September. **With 30
days, many accounts would be silently signed out each autumn**, at the exact moment they need the
app. (INFER: I have no usage data by month. The planner can check it against real activity.)

- Set the **realm** to 365 days.
- The client value "allows shorter" timeouts only
  (<https://www.keycloak.org/docs/latest/server_admin/#_offline-access>). Copying the sister app's
  client block with a bigger number would do nothing, with no error.
- Leave the absolute maximum off.
- Since 26.8.0, offline tokens carry an expiry date, so the app can know its deadline.

Risk accepted: a stolen unlocked phone gives access for longer. The data is a timetable and
notes, and a password reset ends the session.

### 8.3 Rotation and concurrent refresh

**What the standard says.** RFC 9700 section 2.2.2: "Refresh tokens for public clients MUST be
sender-constrained or use refresh token rotation"
(<https://www.rfc-editor.org/rfc/rfc9700>). The sister app's decision D22 keeps rotation off because the
setting is realm-wide and its realm serves other clients. Ours does not.

**What Keycloak does.** Read in `TokenManager.validateTokenReuse` and `AbstractRefreshTokenProvider`:

- When a token is refused as a replay, Keycloak **detaches the whole session**. The user must
  sign in again. This is a one-way door.
- `refresh_token_max_reuse = N` lets the **current** token be used N extra times.
- Using an older token after a newer one has been used is always refused.

| Case | Reuse 0 | Reuse 2 |
| --- | --- | --- |
| Answer lost in a tunnel, app retries with the same token | **Session destroyed** | Works |
| App killed after the answer, before saving | **Session destroyed** | Works |
| Two refreshes at once, the app keeps the wrong answer | Session destroyed | **Still destroyed** |
| Thief and owner both use the token | Detected | Detected as soon as an older token comes back |

So the allowance and the "one refresh at a time" rule solve two different problems. We need both.
Rules:

- One refresh at a time in the app (the sister app's `TokenModel` does this).
- Save the new token before using the new access token (same).
- **Widgets, background tasks and notification handlers never refresh a token on their own.** They
  either go through the same module in the same process or skip sync.
- On the web server, take a lock per session before refreshing.

**Key-bound tokens (DPoP)** are supported by Keycloak 26.8 and are stronger. They need a signing
key in secure hardware and a proof on each refresh. I found no Expo module for this in the
packages I looked at. Not worth it for a timetable.

### 8.4 Storage

| Item | Where |
| --- | --- |
| Refresh token | `expo-secure-store`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` |
| Access token | Memory only |
| Issuer, subject, email shown in Settings, "sync was on" | MMKV or SQLite, not secret |

Expo plugin options:

- `faceIDPermission: false`: we use no biometrics, and `USE_BIOMETRIC` is already blocked
  (`mobile/app.config.ts:54`).
- `configureAndroidBackup: false`: we have our own backup rules. They are an allowlist, so secure
  storage is already left out. Add a test that keeps it that way.

### 8.5 iOS keychain survives uninstall

Expo's docs: iOS keychain data persists across uninstall with the same bundle id, and this is
"not guaranteed" (<https://docs.expo.dev/versions/latest/sdk/securestore/>).

Without care, a reinstalled app finds an old token with no local data and looks signed in. Fix:
write an install marker in MMKV. At launch, if there is no marker, delete the secure storage
entries, then write the marker. The student starts signed out. The sister app does not do this today.

### 8.6 New phone from an OS backup

| What | iCloud backup | Android Auto Backup |
| --- | --- | --- |
| SQLite and MMKV (all calendar data) | Restored | Restored |
| Refresh token | **Not** restored (this device only) | **Not** restored (not in the allowlist) |

This is what we want. If tokens were copied, two phones would share one token and rotation would
destroy both sessions.

The new phone has all its data, knows who was signed in, and has no token. It shows "Sync is
paused. Sign in again to resume" in Settings only. **It must also create a new device id**,
because the old one came along in the backup. That is a requirement for the sync design.

### 8.7 Session states

| State | Trigger | App behaviour |
| --- | --- | --- |
| Never signed in | Default, forever | App complete. One row in Settings |
| Signed in | Token valid | Sync works |
| Offline | No network, even for weeks | App complete. Changes wait. No message |
| Server trouble | 5xx, timeout, Keycloak down | Same as offline. Retry later with backoff |
| Session ended | Refresh refused | Sync paused, data kept, quiet line in Settings |
| Expired while offline | Found at the next connection | Same as session ended. Waiting changes are kept |
| Signed in again, same person | Same `sub` | Resume and send waiting changes |
| Signed in again, **another** `sub` | Different account | Ask before merging. Never mix silently |

The last line matters. Always compare `sub` after a new sign-in with the one stored locally.

### 8.8 Sign out

The owner decided: ask whether to keep or remove the data.

> **Sign out**
> Your timetable, notes and checklists can stay on this phone.
> [Sign out and keep everything] [Sign out and remove from this phone] [Cancel]

- **Keep** is first. The data becomes plain local data, as if no account ever existed.
- **Remove** warns when changes have not been sent yet, with the number.
- Both revoke the refresh token at Keycloak. This is required: an offline token survives an
  ordinary logout.
- Offline: sign out locally at once, keep the token in a "to revoke" slot, and revoke at the next
  connection.
- Also drop the device's sync registration on the server.

---

## 9. Account deletion

### 9.1 What the stores require OBSERVED

**Apple guideline 5.1.1(v)** (<https://developer.apple.com/app-store/review/guidelines/>):

- "If your app doesn't include significant account-based features, let people use it without a
  login." We comply by design.
- "If your app supports account creation, you must also offer account deletion within the app."
- Extra rules at <https://developer.apple.com/support/offering-account-deletion-in-your-app/>:
  easy to find, deletes the whole record, no "email support", and Sign in with Apple tokens must
  be revoked through the REST API. A confirmation step is allowed.

**Apple guideline 4.8**: an app that uses Google sign-in for the primary account must also offer a
login service that limits data to name and email, lets users hide their email, and does not track
for ads. Email plus password alone does not hide the email. So **Google on iOS means Apple on iOS**.

**Google Play** (<https://support.google.com/googleplay/android-developer/answer/13327111>):
deletion inside the app **and** a web page that works without the app. The page must name the app,
be declared in the Data safety form, and state what is kept and for how long.

### 9.2 The flow

1. App or web: "Delete my account". One confirmation screen says what goes and what stays.
2. "One click" is respected: no password, no waiting period, no survey.
3. The server blocks new sync writes for this user.
4. The server revokes the Apple token, if there is one.
5. The server deletes the Keycloak user, then commits the deletion of our rows (Quest order).
6. The app asks the sign-out question: keep the data on this phone, or remove it.
7. Other devices get a refused refresh and become "session ended". They keep their local data.

The public page `timecalendar.app/account-deletion` (French and English) explains the in-app path
and offers "Sign in and delete" on the web. It works because the web app has the same account
screen.

### 9.3 Revoking Apple's token

Apple's endpoint needs a token or a fresh authorization code
(<https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens>). So something
must hold a token.

| Option | How | For | Against |
| --- | --- | --- | --- |
| **A. Keycloak stores it, our backend reads and revokes** | `store_token = true` for Apple only, Brokering API V2, patched extension | Supported API. No action from the user | Needs the issue 126 patch and a build flag. Backend also holds the Apple key |
| B. Extension that revokes when a user is deleted | Our own Java listener in Keycloak | The key stays in one place, covers every deletion path | Our Java code running in the login server of five products |
| C. Ask the user to confirm with Apple when deleting | A new Apple sign-in gives a fresh token, readable for an hour | No patch needed | An extra step, and it fails if Apple sign-in is lost |
| D. Delete, then show Apple's manual steps | Text and a link | No work | Apple accepts it only when the app has no token |

**Default: A, with D as the fallback when a call fails.** Apple's technote TN3194 says the
deletion must go ahead even without a token, and tells you to point people to
<https://support.apple.com/102571>
(<https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple>).

Brokering API V1 is on by default, but deprecated. V2 is supported, disabled by default, and
needs `--features=identity-brokering-api:v2` at build time. We rebuild the image anyway.

Order matters: revoke **before** deleting the Keycloak user, because the stored token goes with it.

### 9.4 A race to close

Access tokens live for 5 minutes. After deletion, a second phone may still hold a valid one. The
provisioning guard creates a user row on the first call it sees, so **the deleted account would
come back as an empty row**. Quest's provisioner calls `findOrCreate` without a check.

Fix: keep a small table of deleted `(issuer, sub)` for one hour and refuse them. The sister app has the
same idea in `deleted_staff_account` and `purged_sign_in_subject`. The guard's cache must respect
it too.

### 9.5 Apple tells us things too

Apple can call us when a user disables mail forwarding, stops using the app with their Apple ID,
or deletes their Apple ID
(<https://developer.apple.com/documentation/signinwithapple/processing-changes-for-sign-in-with-apple-accounts>).
One URL per app group.

Version 1: receive, verify, log. On `consent-revoked`, end the sessions. **Do not delete the data
automatically**: the student may have other sign-in methods, and nobody pressed "delete".

---

## 10. Domains, theme, email, environments

### 10.1 Login domain

`https://sso.timecalendar.app/realms/timecalendarproduction`

- Same pattern as the sister app's sign-in host: a proxied Cloudflare record, an extra host on the Keycloak
  ingress limited to our realms, and `frontend_url` on the realm.
- One label deep, so Cloudflare's free certificate covers it.
- Preprod uses the same host with its own realm, as the sister app does.
- A later move means rewriting stored issuers and breaks links in sent emails (platform
  `docs/runbooks/<sister-app>-keycloak.md:11-34`). It would also sign out every phone, and need new
  redirect URLs at Google and Apple.

### 10.2 Theme, French first

- A TimeCalendar theme jar, owned by this repo, built with Keycloakify and pulled into the shared
  image by digest. This is the agreed pattern (decision D03 of the production platform project).
- Pages needed: login, register, verify email, reset password, update password, update email, link
  account, confirm link, info, error, expired page.
- Emails needed: verify email, reset password, link account, change email. All in fr and en.
- Default language `fr`, and the app passes `ui_locales`, so an English phone gets English.
- Add the Apple logo and follow Apple's and Google's button rules in the theme.
- Order: Google, Apple, then email. Flat colours only, per the owner's brand rule.

### 10.3 Sender domain

- `mail.timecalendar.app`, sender `noreply@mail.timecalendar.app`, name "TimeCalendar".
- Use the existing `ses-domain` module, a configuration set with bounce events, and an IAM user
  that can only send from that address.
- **Extra record for Apple:** `mail.timecalendar.app TXT "v=spf1 include:amazonses.com -all"`.
- DMARC on the subdomain, `p=quarantine`. The root domain uses Google Workspace mail and has no
  DMARC record today: that is a separate task.

### 10.4 Environments

| Environment | Realm | Email | Google | Apple |
| --- | --- | --- | --- | --- |
| Local (`pnpm worker up`) | One realm per checkout, on a shared local Keycloak | Mailpit | Off by default | Impossible, Apple refuses localhost |
| Preprod | `timecalendarpreprod` | Mailpit | Its own Google project | Its own Services ID |
| Production | `timecalendarproduction` | SES | Its own Google project | Its own Services ID |

- **Local.** Worker env gives each checkout its own database, so give each one its own realm,
  created from a template in the repo with that checkout's redirect URLs. Keycloak joins
  `server/docker-compose.worker.yml`. It should start only on demand (for example
  `pnpm worker up --auth`), because most work does not need it and it uses a lot of memory.
- **Automated tests.** Do not start Keycloak. Sign test tokens with a local key and use the admin
  module's `forTest()` stub.
- **Mobile.** The backend can be switched at runtime (`mobile/src/config/backend-environment.ts`).
  The issuer must follow it, and secure storage keys must include the environment. Otherwise a
  preprod token is sent to production.
- Preview and production builds share the bundle id and scheme, so both realms must accept
  `fr.samuelprak.timecalendar://oauth/callback`.

---

## 11. Web sessions

### 11.1 Choice

| | Tokens in the browser (siblings) | Session on the server |
| --- | --- | --- |
| A script injection can steal the token | Yes | No |
| Works with server functions | Awkward | Natural |
| Extra parts | None | Session store, lock, cookie |
| Recommended by RFC 10017 for personal data | No | "strongly recommended" |

RFC 10017, "OAuth 2.0 for Browser-Based Applications", was published in August 2026
(<https://datatracker.ietf.org/doc/rfc10017/>). I read the text in draft 26, not in the final RFC.

### 11.2 Design

- Confidential client, PKCE on, callback `https://timecalendar.app/auth/callback`.
- Cookie `__Host-tc_session`: random 256-bit id, `HttpOnly`, `Secure`, `Path=/`, no `Domain`.
- **`SameSite=Lax`, not Strict.** The RFC prefers Strict. With Strict, a student who follows a link
  from an email or a chat would look signed out on the first page. Lax plus a CSRF check is the
  documented TanStack Start setup
  (<https://tanstack.com/start/latest/docs/framework/react/guide/authentication-server-primitives>).
- Session store in the existing Redis, with its own key prefix, and the refresh token encrypted.
  Losing Redis only means signing in again.
- One lock per session around the refresh (section 8.3).
- A separate short-lived cookie for the sign-in state, the nonce and the PKCE verifier.
- Offline token with a client idle time of 30 days. Shorter than the realm, so this one does work.
- "Stay signed in on this computer" is **off** by default: the cookie ends with the browser and the
  server session after 12 hours. Students use library computers.
- **CSRF trap.** TanStack Start adds its CSRF protection by itself only while there is no
  `src/start.ts`. We have none today. The day someone adds that file, they must also add
  `createCsrfMiddleware`, or the protection is silently gone.
- The anonymous web app keeps working as today, with no cookie at all.

---

## 12. Server side

- `@UseGuards(JwtAuthGuard, <provisioning guard>)` on the account and sync controllers only.
- Check issuer, audience `app` and RS256.
- Table `app_user`: `id`, `issuer`, `subject`, `email` (nullable), `created_at`. Unique on
  `(issuer, subject)`. **Never use the email as a key**: it changes, and relay addresses are not
  the person's address.
- The email in our table is a copy for display. Keycloak owns it.
- Calendar tokens stay valid without an account. Signing in must not change how anonymous phones
  read calendars.
- Logs already hide authorization headers, cookies and tokens
  (`server/src/config/observability/sanitize-log.ts:37`). Add `code`,
  `refresh_token` and `code_verifier`.

**Load on the shared Keycloak (INFER).** Each refresh with rotation writes to the Keycloak
database. Refresh only when sync has something to do, not at every app start, and add random
delay in early September. Measure before launch: a TimeCalendar peak would also slow down the sister app's
sign-in.

---

## 13. Store review

- Reviewers can use the whole app without an account. Say so first in the review notes.
- Guideline 2.1 asks for "an active demo account" for account features, and for live backend
  services.
- Create one **email plus password** account in the production realm, already verified, with sample
  data. Do not give reviewers a Google account: Google may ask for a phone check from a new place.
- Google Play has the same need in the "App access" form.
- Protect it: exclude it from inactivity cleanup, and reset its data on a schedule.
- **Over-the-air updates.** Native modules need a store release. After that, screens can be fixed
  over the air. But guideline 2.5.19 forbids "hidden, dormant, or undocumented features". If
  sign-in ships behind a flag that is off, tell App Review in the notes, or leave it on for them.
- Keycloak's brute force protection locks an account after 5 failed passwords. A reviewer can hit
  it. Put the exact password in the notes, without look-alike characters.

---

## 14. Edge cases: cover or not

| Case | Decision | How |
| --- | --- | --- |
| Never signs in | **Cover** | Nothing changes for them |
| Summer without opening the app | **Cover** | 365 days |
| Refresh answer lost | **Cover** | Reuse allowance of 2 |
| Two refreshes at once | **Cover** | One at a time, lock on the web |
| Session ends while offline | **Cover** | Paused, data kept |
| Phone restored from a backup | **Cover** | Sign in again, new device id |
| Reinstall on iPhone | **Cover** | Install marker |
| Signs in to a different account | **Cover** | Compare `sub`, ask |
| Hide My Email creates a second account | **Cover partly** | Show the method, link in app. No server-side merge |
| Merge two accounts on the server | **Not covered** | Sign out, keep the data, sign in to the other |
| Verification link opens elsewhere | **Cover** | Button back to the app |
| University address closed | **Cover partly** | Change email and add a password while still signed in |
| Stolen phone | **Cover** | Password reset with "sign out other sessions" |
| Stolen phone, Google-only user | **Cover partly** | Web account screen, "sign out everywhere", using `logoutUser`. See open question 6 |
| Deleted, then signs in again | **Cover** | New `sub`, new empty account, ask about local data |
| Deletion while another phone is syncing | **Cover** | List of deleted accounts |
| Keycloak down | **Cover** | Same as offline |
| Phone clock wrong | **Cover** | Use `expires_in` and the 401 retry, not only the clock |
| Several accounts at once on one phone | **Not covered** | One account |
| Passkeys | **Not now** | Supported by Keycloak 26.8, can come later without an app change |
| Two-factor codes | **Not now** | Same |
| Microsoft or university sign-in | **Not now** | Can be added in the realm |
| QR code sign-in between phone and web | **Not now** | Device grant stays blocked |
| Young users | **For the legal researcher** | France sets the age of digital consent at 15. NOT CHECKED here |

---

## 15. Terraform and code changes

All of this can be code. **Merging applies it.** The snippets show the shape. I have not run them.

### 15.1 Keycloak image (`lyrolab/keycloak`)

1. Base image `quay.io/keycloak/keycloak:26.8.4` or later.
2. Copy the Apple extension jar 1.18.x with the issue 126 fix, by digest.
3. Copy the TimeCalendar theme jar, by digest.
4. Add `--features=identity-brokering-api:v2` to `kc.sh build`.

Then follow platform `docs/runbooks/lyrolab-keycloak-upgrade.md`. Check every custom login theme:
26.8 changed the markup of the social buttons.

### 15.2 `app-realm` module, new inputs

Every default keeps the other realms unchanged.

```hcl
variable "default_locale" {
  type    = string
  default = "en"
}

variable "offline_session_idle_timeout" {
  description = "How long an offline session lasts without use. Clients can only shorten it."
  type        = string
  default     = null
}

variable "refresh_token_rotation" {
  type    = object({ max_reuse = number })
  default = null
}

variable "app_access_type" {
  description = "PUBLIC for browser clients, CONFIDENTIAL for a server-side session."
  type        = string
  default     = "PUBLIC"
}

variable "apple" {
  type = object({
    services_id = string
    team_id     = string
    key_id      = string
    private_key = string
  })
  default   = null
  sensitive = true
}
```

```hcl
# keycloak_realm.this
offline_session_idle_timeout = var.offline_session_idle_timeout
revoke_refresh_token         = var.refresh_token_rotation == null ? null : true
refresh_token_max_reuse      = try(var.refresh_token_rotation.max_reuse, null)

internationalization {
  supported_locales = ["en", "fr"]
  default_locale    = var.default_locale
}

# keycloak_openid_client.app
access_type = var.app_access_type

# keycloak_oidc_google_identity_provider.google
store_token    = false
default_scopes = "openid email"
extra_config   = { prompt = "select_account" }

resource "keycloak_oidc_identity_provider" "apple" {
  count = var.apple == null ? 0 : 1

  realm         = keycloak_realm.this.id
  alias         = "apple"
  provider_id   = "apple"
  display_name  = "Apple"
  client_id     = var.apple.services_id
  client_secret = var.apple.private_key # the .p8 content on one line

  # Required by the resource. The extension overrides both.
  authorization_url = "https://appleid.apple.com/auth/authorize"
  token_url         = "https://appleid.apple.com/auth/token"

  # Without this the resource sends "openid" and Apple returns no email.
  default_scopes = "name%20email"

  trust_email = true
  store_token = true # needed to revoke on account deletion
  sync_mode   = "IMPORT"

  extra_config = {
    teamId = var.apple.team_id
    keyId  = var.apple.key_id
  }
}
```

Notes:

- No realm uses `google` today, so changing it breaks nobody.
- Also output the `app` client secret when it is confidential.
- Check the plan of **all** realms. A `null` should leave the current value alone. NOT CHECKED.

### 15.3 `terraform/envs/keycloak-lyrolab/timecalendar.tf`

```hcl
locals {
  timecalendar_sso_url = "https://sso.timecalendar.app"

  timecalendar_realms = {
    timecalendarpreprod = {
      realm_id = module.timecalendarpreprod.realm_id
      redirect_uris = [
        "fr.samuelprak.timecalendar.dev://oauth/callback",
        "fr.samuelprak.timecalendar://oauth/callback", # preview builds
      ]
    }
    timecalendarproduction = {
      realm_id      = module.timecalendarproduction.realm_id
      redirect_uris = ["fr.samuelprak.timecalendar://oauth/callback"]
    }
  }
}

module "timecalendarproduction" {
  source = "../../modules/providers/keycloak/app-realm"

  realm                          = "timecalendarproduction"
  display_name                   = "TimeCalendar"
  app_urls                       = ["https://timecalendar.app"]
  app_base_url                   = "https://timecalendar.app"
  app_access_type                = "CONFIDENTIAL"
  frontend_url                   = local.timecalendar_sso_url
  registration_allowed           = true
  registration_email_as_username = true
  verify_email                   = true
  default_locale                 = "fr"
  offline_session_idle_timeout   = "8760h"
  refresh_token_rotation         = { max_reuse = 2 }
  deletion_client_enabled        = true
  login_theme                    = "timecalendar"
  email_theme                    = "timecalendar"
  user_profile_attributes        = local.timecalendar_profile # names admin-only, not required
  smtp                           = local.timecalendar_production_smtp
  google                         = var.timecalendar_production_google
  apple                          = var.timecalendar_production_apple
}

resource "keycloak_openid_client" "timecalendar_mobile" {
  for_each = local.timecalendar_realms

  realm_id  = each.value.realm_id
  client_id = "timecalendar-mobile"
  name      = "TimeCalendar mobile app"
  enabled   = true

  access_type                  = "PUBLIC"
  standard_flow_enabled        = true
  implicit_flow_enabled        = false
  direct_access_grants_enabled = false
  pkce_code_challenge_method   = "S256"
  consent_required             = false

  valid_redirect_uris             = each.value.redirect_uris
  valid_post_logout_redirect_uris = each.value.redirect_uris
  web_origins                     = []
}
```

Also needed:

- `timecalendarpreprod`: the same with Mailpit, its own Google and Apple values, and
  `https://preprod-web.timecalendar.app` (platform
  `kubernetes/clusters/do-fra1-cluster01/20-apps/timecalendar-preprod/values.yaml:84`).
- Audience mapper adding `app` to mobile tokens (copy `<sister-app>.tf:1428`).
- Mobile default scopes `acr basic email roles web-origins`, optional scope `offline_access`
  (copy `<sister-app>.tf:1441`). A new client otherwise receives every optional scope of the realm.
- Role scope mapping `account/manage-account-links` for the clients that offer linking.
- Web client: optional scope `offline_access`, and `client_offline_session_idle_timeout = "2592000"`.
  The `app` client lives in the module, so this needs an input too.
- A policy refusing device code, token exchange, JWT bearer and CIBA (copy `<sister-app>.tf:1064`).
- The deletion client allowed to read Apple tokens through Brokering API V2. NOT CHECKED: the
  attribute names.
- Optional: a `keycloak_workflow` deleting accounts whose email was never verified after 7 days.

### 15.4 Workflows and secrets

- Add these to **both** `terraform-plan-keycloak-lyrolab.yml` and
  `terraform-apply-keycloak-lyrolab.yml`: `TF_VAR_timecalendar_{preprod,production}_google`,
  `TF_VAR_timecalendar_{preprod,production}_apple`, and
  `TF_VAR_timecalendar_production_smtp_{username,password}`.
- Add `timecalendar` to `prepare-quest-account-deletion.yml` and its helper script.
- Sealed for the backend: `KEYCLOAK_ADMIN_CLIENT_SECRET`, Apple team id, key id and private key.
- Sealed for the web app: the OIDC client secret, a session encryption key, the Redis address.

### 15.5 Infra

- DNS `sso.timecalendar.app`, A record to the cluster's address, proxied (copy the sister app's DNS file).
- Keycloak `values.yaml` `extraHosts`: `sso.timecalendar.app` with `/realms/timecalendarpreprod`,
  `/realms/timecalendarproduction`, the two `/admin/realms/...` paths and `/resources`.
- `timecalendar-production-ses.tf`: configuration set, `ses-domain` module, SNS topic for bounces,
  IAM user (copy `<sister-app>-production-ses.tf`).
- SPF TXT on `mail.timecalendar.app`, and DMARC on `_dmarc.mail.timecalendar.app`.

### 15.6 This repository

| Area | Change |
| --- | --- |
| `mobile/app.config.ts` | Second scheme, secure store plugin options, privacy manifest (`Linked: true` for email, user id and synced content) |
| `mobile/package.json` | `expo-auth-session`, `expo-secure-store` |
| `mobile/src/features/account/` | Token model from the sister app, account screen, sign-out dialog, deletion |
| `server/src/modules/account/` | `GET /me`, `DELETE /me`, user table, deleted accounts table, Apple revocation, Apple notifications |
| `web/` | Session store, `/auth/login`, `/auth/callback`, `/auth/logout`, account page, public deletion page |
| `worker.config.mjs`, `server/docker-compose.worker.yml` | Optional local Keycloak |
| `keycloak-theme/` (new) | Login and email theme |
| `web/src/app/privacy-policy/` | New section on accounts, in fr and en |

---

## 16. What only a human can do

### 16.1 Apple Developer

Role: Account Holder or Admin.

1. **Identifiers, App IDs, `fr.samuelprak.timecalendar`:** enable "Sign in with Apple", as the
   primary App ID.
   - Server-to-server notification URL:
     `https://api-v2.timecalendar.app/<path chosen by the backend ticket>`.
   - Regenerate the provisioning profiles if Apple marks them invalid.
2. **Identifiers, Services IDs:** create two, both attached to that primary App ID.

   | | Production | Preprod |
   | --- | --- | --- |
   | Description, shown to users | TimeCalendar | TimeCalendar Preprod |
   | Identifier | `fr.samuelprak.timecalendar.signin` | `fr.samuelprak.timecalendar.signin.preprod` |
   | Domain | `sso.timecalendar.app` | `sso.timecalendar.app` |
   | Return URL | `https://sso.timecalendar.app/realms/timecalendarproduction/broker/apple/endpoint` | `https://sso.timecalendar.app/realms/timecalendarpreprod/broker/apple/endpoint` |

3. **Keys:** create one key with "Sign in with Apple" for the primary App ID.
   - The file downloads **once**. Store it in the vault straight away.
   - Note the Key ID and the Team ID.
   - At most 2 keys per primary app, so keep the second slot free for rotation.
4. **Services, Sign in with Apple for Email Communication:** register `mail.timecalendar.app`,
   `bounce.mail.timecalendar.app` and `noreply@mail.timecalendar.app`. Do this **after** the SPF
   record is live. Apple shows a green check when SPF passes.

### 16.2 Google Cloud

Create **two projects**, one per tier. Google asks for separate projects
(<https://developers.google.com/identity/protocols/oauth2/policies>).

1. **Branding:** name `TimeCalendar`, logo, support email, home page `https://timecalendar.app`,
   privacy policy `https://timecalendar.app/privacy-policy`, authorized domain `timecalendar.app`.
2. **Audience:** External. Preprod stays in "Testing" with named testers. Production goes to
   "In production".
3. **Data access:** only `openid` and `userinfo.email`. These are not sensitive scopes, so there is
   no security review.
4. **Client:** type **Web application**. Not iOS and not Android, because Keycloak is the client.
   - Redirect URI, production:
     `https://sso.timecalendar.app/realms/timecalendarproduction/broker/google/endpoint`
   - Redirect URI, preprod:
     `https://sso.timecalendar.app/realms/timecalendarpreprod/broker/google/endpoint`
   - No JavaScript origins.
5. **Brand verification,** so that Google shows our name and logo
   (<https://support.google.com/cloud/answer/13464321>):
   - verify `timecalendar.app` in Search Console with an account that is owner or editor of the project;
   - the home page must describe the app and link to the same privacy policy;
   - the policy must say how Google data is used.

   Start early. NOT CHECKED: how long it takes now.

### 16.3 Amazon SES

1. Check that the account is out of the sandbox in eu-central-1. It should be, since Quest and
   the sister app send from it. NOT CHECKED.
2. After the Terraform apply, check that `mail.timecalendar.app` is verified for DKIM and MAIL FROM.
3. Create an access key for the new IAM user, convert it to an SMTP password, and store both as
   GitHub secrets. Follow what was done for the sister app.
4. Send a test to an iCloud, a Gmail and an Outlook address, and to one Apple relay address.

### 16.4 App Store Connect

- Privacy labels: email address, user ID and user content, **linked to the user**, for app
  functionality, no tracking. Upload with the first build that has sign-in.
- Review notes: "Full app without an account. Sign-in is optional, in Settings. Demo account: ...
  Delete account: Settings, Account and sync."

### 16.5 Play Console

- Data safety: data types, encrypted in transit, deletion URL
  `https://timecalendar.app/account-deletion`.
- App access: the same demo account.

---

## 17. Device checks to do first

Do these before writing tickets for the account screens. Each one can change the design.

| # | Question | If the answer is bad |
| --- | --- | --- |
| 1 | Does Apple's native sheet appear inside the iOS sign-in session? | Accept the web page |
| 2 | Does Apple accept a forwarded `prompt=login`? | Use `max_age=0` |
| 3 | Email sign-up on iPhone: what does the student see after tapping the link? | Build the "back to app" path, or look for a code by email |
| 4 | Cut the network during a refresh, with rotation on and reuse 2 | Rotation off, and record the exception |
| 5 | Read and revoke an Apple token older than one hour, with the patched jar | Option C in 9.3 |
| 6 | Does `logoutUser` end a phone's offline session? | See open question 6 |
| 7 | Does the first Google sign-in finish without a name page? | Adjust the profile attributes |

---

## 18. Security facts behind the upgrade OBSERVED

From the 26.8.3 (2026-12-15) and 26.8.4 (2026-12-21) release notes,
<https://github.com/keycloak/keycloak/releases>:

| Issue | Why it matters to us |
| --- | --- |
| CVE-2026-127227: the post-broker login flag is not tied to the user who finished it | Account takeover. Touches social login directly |
| CVE-2026-133227: Unicode email domains can send a reset email to another domain | Public sign-up with email |
| CVE-2026-118425: bypass of the redirect address allowlist | Every client |
| CVE-2026-125652: mandatory PKCE not applied in one path | Mobile client |
| Issue 55149: an in-app action fails with "already authenticated as different user" after an email change | "Change email" then "Change password" |
| 26.8.3 adds a 30-second pause between reset emails | The theme should say so |

Other realms on the instance benefit too, so the upgrade stands on its own. It should not wait
for this project.

---

## 19. Not checked

- Nothing was run: no Keycloak, no phone, no Terraform plan. Code reading only.
- The live realm settings. I read Terraform, not the server.
- The cost of issue 126 beyond reading the code. I did not build the patched jar.
- Whether the Apple team is an individual or an organisation. Limits: 32 or 100 email sources, 10
  or 100 website URLs.
- The number of accounts to expect, and so the real load on Keycloak.
- The legal side of accounts for minors, and the retention of deleted accounts in backups.
- Apple's page describing the authorization request parameters did not load.
- Whether Terraform can create the Google client. I assumed it cannot.

---

## 20. What would change my mind

| If this became true | I would |
| --- | --- |
| Keycloak ships a supported exchange that accepts Google and Apple tokens, creates users and returns a refresh token to a public client | Add native sheets on top of the same realm |
| The device checks show that the iOS sheet confuses people | Try `kc_idp_hint` buttons first, native sheets second |
| Apple revocation cannot work on the shared image | Launch with email only, or give TimeCalendar its own Keycloak |
| The sister app's owner refuses extra jars in the shared image | Same: its own Keycloak instance |
| The load test shows September peaks slowing sibling apps | Its own Keycloak, on the same login domain. **R5 makes this possible without changing issuers** |
| Rotation signs people out in practice | Turn it off and write down the RFC 9700 exception |
| Very few students want Google or Apple | Drop both. This removes guideline 4.8, the extension, the patch, the relay and two consoles |

The last line deserves thought. **Email plus password alone would remove a large part of the work in
this document** (my estimate, not measured). The owner asked for the three methods, so I planned for them. But the account is
never pushed, so conversion is not a goal, and that is the usual reason to add social login. The
argument for keeping them is section 7.3: email sign-up on a phone is the least pleasant path.

---

## 21. Open questions, each with my default

1. **One "Sign in" button, or three buttons in the app?** Default: one.
2. **Login domain?** Default: `sso.timecalendar.app`, for both realms.
3. **How long without use before signing in again?** Default: 365 days on mobile, 30 days on the
   web with "stay signed in", 12 hours without.
4. **Who maintains the patched Apple extension?** Default: send the fix upstream, pin our own build
   until it is released.
5. **Can the shared Keycloak take the upgrade, the Apple jar and the theme in one release?**
   Default: no. Upgrade first, alone. Then jar and theme.
6. **"Sign out everywhere" in the account screen?** Default: yes, on the web, for lost phones. The
   admin call sets a "not before" date for the user (`UserResource.logout`), which should also
   refuse older offline tokens. Prove it with device check 6.
7. **Ask for a new sign-in before deleting the account?** Default: no. One confirmation screen.
8. **Shipped but switched off at review?** Default: no. Leave it on, and describe it in the notes.
9. **Realm names?** Default: `timecalendarpreprod` and `timecalendarproduction`, as the siblings do.
   Students see the name in the address bar, and it cannot change later.
10. **Is TimeCalendar's Apple team the same as the sister app's?** Default: assume not. If it is the same,
    the relay email limit is shared.
