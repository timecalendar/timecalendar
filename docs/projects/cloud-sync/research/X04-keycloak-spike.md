# X04. Keycloak spike: what a real server does

Run on 2026-12-23 against `quay.io/keycloak/keycloak:26.8.4`, the version R05 asks for (the image is public).
Everything in section 3 is **OBSERVED** (I ran it and read the answer) unless a line says **INFERRED**. Section 6 lists what is **NOT TESTED**.
Scripts, raw results, screenshots and the realm export are in [X04-keycloak-spike/](X04-keycloak-spike/README.md).

## 1. Summary

1. R05's main choices hold: offline tokens, 365 days set on the realm, rotation with a reuse allowance of 2, no automatic linking.
2. **The backend guard needs one more check.** `JwtAuthGuard` with audience `app` still accepts the web client's ID token and any service token that carries that audience. Check `typ` and `azp` too.
3. **Email sign-up changed in Keycloak 26.7.** The form asks only for an email. The password is chosen after the link in the mail, in whichever browser opened that link.
4. That change is what blocks the "attacker registers your address first" attack. With the old form switched back on, I took over the victim's account.
5. In the iPhone case (simulated: two browsers that share no cookies), the waiting page in the sign-in sheet never updates by itself. But one reload turns it into a sign-in form, and signing in there completes the app's original request. Our theme can do that reload.
6. The verification link lives **5 minutes** by default. Raise it.
7. After a sign-in with `offline_access`, the browser keeps **no** Keycloak session, unless a web session was already open. "Change password" or "Link Apple" from the app therefore normally starts with a new sign-in.
8. "Sign out other devices" on the new-password page is **not ticked by default**. A password reset does not protect a stolen phone unless the student ticks it.
9. Deleting a user kills refresh at once. An access token already issued passes our guard for up to 5 more minutes. Signing up again gives a new `sub`.
10. One local Keycloak can serve every checkout, with one realm each: about 1.2 s per realm, about 600 MB of memory, 30 to 85 s to start on this loaded machine.

### Recommendations, ranked by confidence

| # | Recommendation | Confidence | Proof |
| --- | --- | --- | --- |
| 1 | Set the 365 days on the **realm**, before the first user signs in | Very high | 3.1 |
| 2 | Backend checks `typ === "Bearer"` and `azp`, on top of issuer and audience | Very high | 3.9 |
| 3 | Never switch on "Always set password on register form" | Very high | 3.4 |
| 4 | Rotation on, reuse 2, one refresh at a time, at most 2 retries with the same token | Very high | 3.2 |
| 5 | `full_scope_allowed = false`, and map `manage-account-links` to both clients | Very high | 3.4 |
| 6 | Remove first and last name from the user profile, do not just hide them | Very high | 3.5 |
| 7 | Verification link valid for 24 hours | High | 3.6 |
| 8 | Tick "sign out other devices" by default. After an in-app password change, the app must use the code in the callback to get new tokens | High | 3.3 |
| 9 | Use `max_age=0`, never `prompt=login` | High for Keycloak, Apple's side not tested | 3.8 |
| 10 | One shared local Keycloak, one realm per checkout, started only on request | High | 3.10 |
| 11 | The waiting page reloads itself when it becomes visible | Medium, needs an iPhone | 3.6 |

## 2. Setup

| Part | What I used |
| --- | --- |
| Keycloak | 26.8.4, `start-dev`, PostgreSQL 17, `--features=identity-brokering-api:v2` as R05 plans, 900 MB limit |
| Email | Mailpit |
| "Google" and "Apple" | A small mock OIDC server, through Keycloak's generic `oidc` provider. It logs what Keycloak sends |
| Built-in Google provider | Created with a made-up client id. I only read the address it redirects to. Google was never contacted |
| Mobile app | A script that does code plus PKCE with `fr.samuelprak.timecalendar://oauth/callback` |
| Browsers | Scripted cookie jars, and real Chromium with two separate profiles for topic 6 |
| Backend guard | The real `JwtAuthGuard` and `JwtStrategy` from `@lyrolab/nest-shared` 2.13.1, with a faked HTTP request object |

One realm per test, all from one template. Nothing contacted `sso.lyrolab.fr`, Google or Apple.

Documentation read on 2026-12-23: the Keycloak docs and the Terraform provider docs through Context7 (`/keycloak/keycloak`, `/keycloak/terraform-provider-keycloak`), and the [26.7 and 26.8 release notes](https://www.keycloak.org/docs/latest/release_notes/index.html) from their source files.

## 3. Results

### 3.1 How long an offline session lasts

| Claim | How | Result | Consequence |
| --- | --- | --- | --- |
| The realm value governs | Realm 8 s, client unset | Three refreshes 5 s apart work, each one restarts the clock. After 11 s idle: refused | R05 R3 confirmed |
| A longer client value does nothing | Realm 8 s, client 3600 s | `refresh_expires_in` is 8. Refused after 11 s. No warning anywhere | Set the realm, not the client |
| A shorter client value works | Realm 3600 s, client 8 s | `refresh_expires_in` is 8. Refused after 11 s | 30 days for the web client works |
| No grace period | All cases above | The token carries its own `exp`, and a token with an 8 s life was refused after 11 s | The app can know its deadline |
| Raising the value later | Raised to 3600 s before expiry | A phone that refreshes in time gets the new length. A phone that does not still expires on its old date | Set 365 days **before the first user** |

The answer when idle time is exceeded, HTTP 400:

```json
{"error":"invalid_grant","error_description":"Token is not active"}
```

### 3.2 Rotation

`T0` is the token on the phone. `T1` and `T2` are its successors.

| Case | Reuse 0 | Reuse 1 | Reuse 2 |
| --- | --- | --- | --- |
| Lost answer, retry with `T0` | Refused, session dead | 1 retry works, the 2nd kills it | 2 retries work, the 3rd kills it |
| App killed before saving, then normal life | Session dead | Works | Works |
| Two refreshes at once, app keeps the **last** answer | Session dead | Works, 6 of 6 | Works, 6 of 6 |
| Two refreshes at once, app keeps the **first** answer | Session dead | Next refresh kills it, 6 of 6 | Next refresh kills it, 6 of 6 |
| `T0` used again after `T1` was used | Session dead | Session dead | Session dead |
| Other phone of the same user | Not affected | Not affected | Not affected |

"Dead" means the newest valid token is refused as well. All errors are HTTP 400 `invalid_grant`:

| Description | Meaning |
| --- | --- |
| `Maximum allowed refresh token reuse exceeded` | Too many retries with the current token |
| `Stale token` | An older token came back |
| `Session doesn't have required client` | Any token of a session already killed by one of the two above |
| `Offline user session not found` | Signed out, revoked, or user deleted |
| `Token is not active` | Idle too long |
| `User disabled` | Disabled. The same token works again once the user is enabled |

Consequences:

- Reuse 2 plus "one refresh at a time" is right. Neither is enough alone.
- **The app must cap its own retries.** An automatic retry loop on a bad network burns the allowance in seconds. At most 2 retries with the same token, and only after a network error. The count survives a server restart.
- The error code alone is enough for the app's rule. Do not parse the description.

### 3.3 What ends a phone's session

| Event | Phone's next refresh |
| --- | --- |
| Keycloak restart | Works. Web session and browser sign-on survive too |
| Password reset by mail, box not ticked (the default) | **Works** |
| Password reset by mail, "sign out other devices" ticked | Refused |
| Password changed from the app, box not ticked | Works, on this phone and the others |
| Password changed from the app, box ticked | Refused, **including on the phone that made the change**. The callback carries a `code`, and exchanging it gives that phone a new working session |
| Browser logout with the ID token | Works, so the app must revoke by itself |
| `/revoke` or `/logout` called with the refresh token | Refused |
| Admin "log out user" (`logoutUser` in nest-shared) | Refused. Signing in again works |
| User disabled, then enabled | Works again, even if a refresh was refused in between |
| Email address changed | Works |

**What stays in the browser after the app signs in** (`03a-browser-session`):

| Before | Scope asked | Browser session afterwards | Next sign-in |
| --- | --- | --- | --- |
| Nothing | `openid email` | Yes | Silent |
| Nothing | `openid email offline_access` | **None** | Sign-in page again |
| Web app already signed in | `openid email offline_access` | The web one, untouched | Silent, as the web user |

R05's open question 6 is answered: `logoutUser` does end offline sessions, so "Sign out everywhere" can use it.

### 3.4 Linking accounts

| Case | Result |
| --- | --- |
| Email account, then Google with the same address | "Ce compte existe déjà", choose to link, then prove it by mail (default) or by password ("Essayer une autre méthode"). Same `sub` afterwards |
| Google, then register with the same address | "Ce courriel est déjà associé à un compte existant." No hint about Google |
| Google-only account, password typed | "Nom d'utilisateur ou mot de passe invalide", again no hint |
| Google-only account, "forgot password" | Gives it a password. Still one account |
| Google, then Apple with a relay address | Second account, no warning |
| `email_verified: false` from the provider, `trustEmail` on | Keycloak ignores the trust and asks for verification |
| `email_verified` missing, `trustEmail` on | Accepted as verified |

**Linking from the app** (`kc_action=idp_link:apple`):

| Setup | Result |
| --- | --- |
| "Full scope allowed" on (the default, but deprecated) | Works |
| Full scope off, role `manage-account-links` mapped to the client | Works. **Use this one** |
| Full scope off, role not mapped | Returns to the app with `kc_action_status=error` |
| User lacks the role | Same |
| That Apple identity already belongs to another account | Error page inside the sheet, HTTP 400. The app is not called back |

What the student goes through: sign in again, "Voulez-vous lier votre compte avec Apple ?", Apple, back to the app with `kc_action_status=success`. The phone's existing session keeps working.

**An attacker registers the victim's address first:**

| Realm | Outcome |
| --- | --- |
| Default since 26.7 | **Safe.** The attacker never gets to choose a password. The victim ends with Google linked and their own password |
| "Always set password on register form" switched on | **Account takeover.** The victim follows the mails, and the attacker then signs in with the password they had chosen |

The safe path is tedious for the victim: a linking mail, a verification mail, then a forced password, although they only wanted Google. INFERRED: deleting never-verified accounts after a few days would make this rare.

### 3.5 Names and missing email

| Provider sends | Names hidden, optional | Names required (module default today) |
| --- | --- | --- |
| Email, no name | **No page at all**, straight back to the app | Form asking for email, first name, last name |
| Email and name | No page | Not tested |
| No email | Form with one field, email. Then a verification mail | Not tested |

Hidden is not the same as absent: when the provider sends a name, Keycloak still **stores** it. Removing `firstName` and `lastName` from the realm's user profile stops that. Sign-in still works.

### 3.6 Verification link opened in another browser

Real Chromium, two profiles. Screenshots are in `X04-keycloak-spike/results/shots/`.

**iPhone case (sheet and Safari do not share cookies):**

1. The sheet says a mail was sent. It never refreshes.
2. Safari shows "Confirmez la validité de l'adresse", then one tap later the "choose a password" page.
3. After the password, Safari shows "Votre compte a été mis à jour". No link, no button, no return to the app.
4. The sheet still says "check your mail". Any tap gives "Le délai pour la tentative de connexion est expiré" above a normal sign-in form.
5. **Typing the new password in that form completes the app's original request.** `state` and PKCE still match, and the app gets its tokens.

If the student stops at step 2, the address is verified but the account has **no password**. Only "forgot password" gets them in.

**Android case (shared cookies):** the password page opens in the new tab and that tab returns to the app. The first tab stays on the old page, harmless.

**The link itself:**

| Question | Result |
| --- | --- |
| Lifetime | 5 minutes by default. Raising it for this mail alone works, and the mail then says "1 jour" |
| A mail scanner opens it first | Harmless. It only sees the confirm page, and the student's click still works |
| Expired | Same browser: sign-in form with "Action expirée". Other browser: error page |
| Opened twice | "Votre adresse de courriel a déjà été vérifiée" |

**What the design needs, all in our theme:**

- Reload the waiting page when it becomes visible again. I reloaded it by hand; the automatic trigger is INFERRED. Three reloads before the link was used sent no extra mail. After Safari is done, the reload shows the sign-in form.
- Reword the "delay expired" banner on that form. It is a success seen from the student's side. The email field is empty there, so autofill has to help.
- On Safari's last page: "C'est prêt. Retournez dans TimeCalendar."
- A lifetime of 24 hours for this link.

This is simpler than R05's plan (deep link, close the sheet, reopen with `login_hint`). Keep that plan as the fallback if the reload does not fire on a real iPhone.

### 3.7 Account deletion

| Check | Result |
| --- | --- |
| Admin delete with a live offline session | 204. A second delete gives 404, so treat 404 as success |
| Refresh afterwards | 400 `invalid_grant`, "Offline user session not found" |
| Keycloak's own endpoints with the old access token | Refused at once (`user_session_not_found`, `active: false`) |
| Our `JwtAuthGuard` with the old access token | **Accepted** until it expires, 5 minutes at most |
| Same Google identity signs up again | New account, **new `sub`**. The old refresh token stays dead |
| Deletion client without the `kc-admin-api` scope | 401 on every admin call. With it, and with `manage-users`, it works |

The list of deleted accounts (R05 9.4, R04) is needed. INFERRED: keeping entries for one hour is comfortable, since the longest gap is 5 minutes.

### 3.8 Forcing a new sign-in

With a live browser session, for example the web app open in Safari:

| Request | Page | Sent to a provider without its own `prompt` |
| --- | --- | --- |
| Nothing | None. Silent sign-in as the web user | Nothing |
| `prompt=login` | Password page locked to the current user | `prompt=login` |
| `max_age=0` | The same page | **Nothing** |
| `prompt=select_account` | None. No effect in Keycloak | Not tested |
| `prompt=login` and `kc_idp_hint=apple`, other Apple user | Error: "Vous êtes déjà authentifié avec un autre utilisateur" | Provider already contacted |

- A provider with `prompt=select_account` in its settings always sends that, whatever the client asked. True for the built-in Google provider as well.
- `login_hint` and `ui_locales` are not forwarded.
- On the locked page, a user who has only a password sees no Google or Apple button. The small "Redémarrer la connexion" icon brings the full page back.
- To let someone switch account, end the browser session first. The app's own ID token does it without a question **only** if the app signed in through that same session. Otherwise Keycloak asks for confirmation.

**Advice:** send `max_age=0`, never `prompt=login`. In our theme, turn the icon into a visible "Use another account".

### 3.9 What the backend sees

| Claim | Access token (mobile) | ID token (mobile) |
| --- | --- | --- |
| `iss` | realm address | same |
| `sub` | user id | same |
| `aud` | `["app","account"]` | `timecalendar-mobile` |
| `azp` | `timecalendar-mobile` | `timecalendar-mobile` |
| `typ` | `Bearer` | `ID` |
| `email`, `email_verified` | present | present |
| `auth_time` | present, unchanged after a refresh | present |
| `preferred_username`, names | absent, because we do not ask for `profile` | absent |

`account` appears in `aud` only because of the account role. `AuthUser.name` in nest-shared is therefore `undefined`: show the email.

The real guard:

| Token | Audience `app` checked | No audience |
| --- | --- | --- |
| Mobile or web access token | Accepted | Accepted |
| Mobile ID token | Refused | **Accepted** |
| **Web ID token** (`aud` is `app`) | **Accepted** | **Accepted** |
| Other client, no audience mapper | Refused | **Accepted** |
| Other client or service account, with the mapper | **Accepted** | **Accepted** |
| Refresh token, or a token from another realm | Refused | Refused |

R04 section 1.8 is right without an audience, and still partly right with one. Add the guard from tasks (`packages/backend/src/modules/auth/access-token.guard.ts`) with two allowed clients: `typ === "Bearer"` and `azp` in `["app", "timecalendar-mobile"]`.

### 3.10 A local Keycloak for `pnpm worker up`

Measured while the machine was busy (load average 27 to 31), so times are pessimistic.

| Item | Result |
| --- | --- |
| Image | 265 MB to download, 474 MB on disk |
| First start, `start-dev`, embedded database | 85 s |
| Restart of the same container | 30 s |
| Prebuilt image: build once | 45 s |
| Prebuilt image: first start, 256 MB heap | 37 s |
| Memory, default heap | 603 MB, and 619 MB with 24 realms (limit 640 MB) |
| Memory, 256 MB heap | 468 MB (limit 512 MB) |
| Create one realm through the API | 1.2 s median, 2.9 s slowest, over 25 |
| Delete one realm | 3.1 s |

**One container serves many realms.** The issuer contains the realm name, so checkouts do not mix. Proposed: one shared container, started only with `--auth`, one realm per checkout created through the API and removed with the checkout.

Two traps:

- Keycloak refuses to create a realm whose provider address is plain HTTP on a host it cannot resolve to a private address: `The url [token_url] requires secure connections`. Leave Google and Apple out of the local realm by default.
- The shared container needs its database on a volume, or every recreation loses all realms.

## 4. Corrections to R05

| Section | R05 says | Observed |
| --- | --- | --- |
| 7.4, 8.2, 14 | A password reset ends a thief's session | Only if the student ticks a box that is off by default. Tick it by default in our theme, and offer "Sign out everywhere" |
| 7.2 | Email verification closes the pre-registration attack | The 26.7 sign-up change closes it. With the old form, verification alone does **not** |
| 7.3 | Safari ends on "Your email has been verified" | Safari goes on to "choose a password", then stops on "account updated" |
| 7.3 | The student finds a dead page and must start again | The page recovers with one reload, and the original request still completes |
| 7.2 | A missing role makes linking fail "without any error" | The app receives `kc_action_status=error` |
| 7.2 | Account actions run from the app's account screen | True, but each one starts with a full sign-in unless a web session is open, because the app leaves no browser session |
| 6.4 | `max_age=0` "to test" | Works, and forwards nothing |
| 8.1 | An offline token survives a Keycloak logout | True for a browser logout. `/logout` with the refresh token ends it |
| 8.3 | Reuse 2, two refreshes at once: "still destroyed" | Only if the app keeps the older answer |
| 12 | Check issuer, audience `app` and RS256 | Not enough, see 3.9 |
| 15.3 | Names admin-only and not required | Better to remove them from the profile, or provider names are stored |
| 15.3 | Client blocks do not set full scope | The default is on and deprecated: Keycloak logs a warning at token requests. Set it to `false` and map the role |
| 21, question 6 | To prove | Proved: `logoutUser` ends offline sessions |

R05 device checks 6 and 7 are answered here (with a mock provider for 7). Check 4 is answered on the server side only.

## 5. Settings to ask platform for

Checked together in one realm (`scripts/11-recommended.mjs`) and exported to [realm-export.json](X04-keycloak-spike/realm-export.json). The export uses the mock providers and a local web address. Argument names come from the Terraform provider's documentation. I did not run Terraform.

### 5.1 Realm

| Terraform (`keycloak_realm`) | Value |
| --- | --- |
| `registration_allowed`, `registration_email_as_username`, `login_with_email_allowed` | `true` |
| `duplicate_emails_allowed` | `false` |
| `verify_email`, `reset_password_allowed` | `true` |
| `internationalization` | locales `en`, `fr`, default `fr` |
| `offline_session_idle_timeout` | `"8760h"` |
| `offline_session_max_lifespan_enabled` | `false` |
| `revoke_refresh_token`, `refresh_token_max_reuse` | `true`, `2` |
| `access_token_lifespan` | `"5m"` |
| `attributes` | `"actionTokenGeneratedByUserLifespan.verify-email" = "86400"` |
| User profile | `username` and `email` only, no `firstName` or `lastName` |
| Registration flow | Leave "Always set password on register form" **off** |

### 5.2 Clients

| Setting | `timecalendar-mobile` | `app` (web server) | `account-deletion` |
| --- | --- | --- | --- |
| `access_type` | `PUBLIC` | `CONFIDENTIAL` | `CONFIDENTIAL` |
| `pkce_code_challenge_method` | `S256` | `S256` | none |
| `full_scope_allowed` | `false` | `false` | `false` |
| Redirect URI | `fr.samuelprak.timecalendar://oauth/callback` | `https://timecalendar.app/auth/callback` | none |
| Redirect after logout | `fr.samuelprak.timecalendar://oauth/callback` | the web app's own address | none |
| Default scopes | `acr basic email roles web-origins` | same | `acr basic roles service_account kc-admin-api` |
| Optional scopes | `offline_access` | `offline_access` | none |
| Audience mapper | adds `app`, access token only | same | none |
| Role scope mapping | `account/manage-account-links` | same | `realm-management/manage-users` |
| `client_offline_session_idle_timeout` | not set | `"2592000"` | none |
| Service account role | none | none | `realm-management/manage-users` |

Use `keycloak_generic_role_mapper` for the role scope mappings.

### 5.3 Providers

| Setting | Google | Apple |
| --- | --- | --- |
| `trust_email` | `true` | `true` |
| `store_token` | `false` | R05 9.3 decides |
| `sync_mode` | `IMPORT` | `IMPORT` |
| `prompt` | `select_account` | not set, and never send `prompt=login` |
| First sign-in flow | the default one, no automatic linking | same |

### 5.4 Theme

- "Sign out other devices" ticked by default on the new-password page (see recommendation 8 for the app's part).
- The waiting page reloads when it becomes visible, and explains what to do.
- A visible "Use another account" instead of the small icon.
- "Email already used" and "wrong password" messages that mention Google and Apple.
- The "already linked to another user" page needs a way back to the app.

## 6. Not tested

| What | Why |
| --- | --- |
| Whether the reload fires when the student returns to the iOS sheet | Needs an iPhone. **Check this first** |
| Cookie sharing between the sheet, Safari, Custom Tabs and mail apps | Needs phones. My two cases assume it |
| Password autofill in the sheet after choosing it in Safari | Needs an iPhone |
| The Apple extension: loading on 26.8.4, `form_post`, relay, token bug 126, revocation | Needs real Apple credentials. I did not load the jar |
| How Apple reacts to `prompt=login` | Needs Apple. Avoidable, see 3.8 |
| Whether Google really sends no name with `openid email` | Needs Google |
| Terraform plan and apply, effect on the other realms | Out of scope |
| Upgrade from 26.8.2, and two replicas behind a proxy | I ran a single new server. Two refreshes landing on two replicas is still open |
| Load in September | Not measured |
| The refresh race on a slow mobile network | I sent both requests at once from one machine |

## 7. What did not work

- Parallel tests got in each other's way twice: they shared the mock's "next user", then they shared mailboxes. I separated both by realm and reran the affected tests. The saved results are from after both fixes.
- I could not start a small Nest app from the main checkout (`multer` is missing from its installed packages). I called the real guard and strategy directly instead.
- The first many-realms measurement failed on the provider address described in 3.10. I reran it without providers.

## 8. What would change my mind

- **On an iPhone, the waiting page does not reload on return.** Then use R05's plan: a button in Safari that opens the app, which closes the sheet and reopens sign-in with `login_hint`.
- **The sheet shares cookies with Safari after all.** Then the iPhone behaves like my Android case and the reload matters much less.
- **Two Keycloak replicas count token reuse differently.** Then test reuse 2 on the real cluster again before launch.
- **The Apple extension does not load on 26.8.4, or Apple rejects a request.** Then the version or the extension has to change first. Nothing here covers it.
- **A later Keycloak changes the sign-up form again.** Rerun `04c-attacker` and `06b-old-form` before every upgrade.

## 9. Open questions

| Question | My default |
| --- | --- |
| How long should the verification link live? | 24 hours |
| Do we accept that iPhone students choose their password in Safari? | Yes. The older form is easier but lets an attacker in |
| Should we delete accounts that never verified their email? | Yes, after 7 days, with the deletion client |
| Should a password change sign out the other devices? | Yes, ticked by default, and the student can untick it |
| Who builds the theme changes in 5.4? | TimeCalendar, in its own theme, before the first beta |
| Does `pnpm worker up` start Keycloak? | Only with `--auth`. Everything else runs without it |
