---
kind: ticket
id: T33
epic: E03
status: planned
traces-to: [P05, D07]
depends-on: [T30]
size: S
confidence: medium
---

# T33: [timecalendar] Sign out my other devices

## Outcome

After losing a phone, a student ends every other session from the account screen.

## Scope

- `POST /v1/account/sign-out-others`: lists the offline sessions of the student at the login service and ends each one, except the session named in the token of the request.
- Browsers stop at their next renewal. The API never touches the sessions stored by the website.
- The button and its confirmation, which says that data already on a lost phone stays on it.

**Depends on:** the other phones show the state of T30.

## Definition of done

- The current device stays signed in. The others stop within five minutes, browsers included.

## Acceptance and verification

- Test against the local login server with three sessions, two phones and a browser: two end, the caller renews its token.
- Second device in the state "session ended".

## Product QA

QA: required. Two devices on preprod.

## Likely work sites and reading

- [X04](../../research/X04-keycloak-spike.md) section 3.3
- [screens.md](../../screens.md), sign out everywhere

## Size and confidence drivers

Ending sessions one by one is documented (`DELETE /admin/realms/{realm}/sessions/{id}?isOffline=true`) and was not tried. A first hour decides. If it fails, all sessions end, this device signs in again, and the text says it.
