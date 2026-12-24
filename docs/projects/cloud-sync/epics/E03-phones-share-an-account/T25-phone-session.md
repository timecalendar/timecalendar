---
kind: ticket
id: T25
epic: E03
status: planned
traces-to: [P03, P04, P06, D07, D12]
depends-on: [T50, T51, T53]
size: L
confidence: medium
---

# T25: [timecalendar] Sign in from Settings, and stay signed in

## Outcome

From Settings, a student opens "Compte et synchronisation", signs in with Google, Apple or an email address, sees which account is used, and can sign out. The phone is still signed in after a summer.

## Scope

- The row in Settings, the screen before sign-in, the signed-in state, the line on the school picker of the first launch. Texts and sizes from [screens.md](../../screens.md).
- The account screen is a list of separate parts, one file each, so that T27, T28, T29 and T30 write theirs without editing this one. **This list, with its empty parts, is a small pull request of its own, merged first:** those four tickets do not wait for the rest of this one.
- Sign-in in the system browser with PKCE and the scope `offline_access`. One module holds the tokens and refreshes, one request at a time, and repeats the same refresh at most twice, only after a network error.
- At the first launch of an installation, an old token is erased. Three answers from secure storage: token, none, cannot tell.
- Only `invalid_grant` ends a session. The app then asks `GET /v1/closed-accounts/{id}`, to say "deleted" or "session ended".
- Shown only when the server offers it to the installed version.
- A test holds the list of places allowed to mention the account.
- [Annuler], a closed browser, a wrong clock and no network each have a sentence.

**Depends on:** the types of T50, the clients of T51 and the login server of T53. Secure storage and the sign-in address are in the app already. The answers of T16 and T17 are replaced by stand-ins until T55.

## Definition of done

- Without a tap on that row, the app never contacts the login service.
- Nothing is uploaded: this ticket ends before data moves.

## Acceptance and verification

- Tests of the module: two refreshes at once, lost answer, 401, 5xx, storage unreadable, reinstall, copied phone, preview build that changes server.
- On an emulator with the local login server: the three methods, cancel, return after a killed app.

## Product QA

QA: required, because it changes Settings and the first launch for everyone in the preview channel. Journeys above on the local environment, plus the whole app with the login service unreachable.

## Likely work sites and reading

- `mobile/src/features/account/` (new), `settings/ui/`, `onboarding/`
- `mobile/src/features/about/data/application-info.ts:34`, `mobile/app.config.ts`
- [R05](../../research/R05-auth.md) sections 5.3 and 8, the sister app's `TokenModel`

## Size and confidence drivers

Sign-in is where sibling projects needed corrections: cold start, return to the app. Real Apple and Google come in T39.
