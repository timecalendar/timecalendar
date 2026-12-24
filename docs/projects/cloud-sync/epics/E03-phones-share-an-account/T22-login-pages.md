---
kind: ticket
id: T22
epic: E03
status: planned
traces-to: [P04, D07]
depends-on: [T53]
size: L
confidence: medium
---

# T22: [timecalendar] The sign-in pages speak TimeCalendar's language

## Outcome

The pages of the login service carry the name and colours of TimeCalendar, in French and English, in light and dark, and are usable with a screen reader.

## Scope

- Theme for sign-in, sign-up, email check, password reset, linking and errors. Flat colours. Texts from [screens.md](../../screens.md).
- The link to the privacy policy at sign-up. The policy holds the sentence about age ([D10](../../decisions/D10-privacy-deletion-retention.md)).
- On the reset page, the box that signs out other devices, unticked, with a sentence that mentions a stolen phone.
- Emails in both languages.
- Published as a versioned package. The package exists already, empty.

**Depends on:** its pages are run on the local login server of T53.

## Definition of done

- No page shows a text of another product or an English text to a French student.

## Acceptance and verification

- Stories or screenshots of each page in both languages and both themes, with an accessibility check.
- Sign-up, link in the email and reset, run on the local login server.

## Product QA

QA: required, because these pages are read by students before any screen of ours. On the local login server, on a phone-sized window.

## Likely work sites and reading

- The themes `lyro-quest` and `lyro-tasks` as models
- [R05](../../research/R05-auth.md) section 10.2, [X04](../../research/X04-keycloak-spike.md) section 4

## Size and confidence drivers

Many pages and texts. Version 26.8 changed the markup of the buttons for Google and Apple.
