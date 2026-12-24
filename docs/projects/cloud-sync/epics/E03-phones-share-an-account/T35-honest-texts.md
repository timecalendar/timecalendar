---
kind: ticket
id: T35
epic: E03
status: planned
traces-to: [P03, P09, D10, D12]
depends-on: []
size: M
confidence: high
---

# T35: [timecalendar] What we publish is what the app does

## Outcome

The privacy policy, the store pages, the review notes and the texts in the app and on the website say the truth for students with and without an account.

## Scope

- The ten statements listed in [R08](../../research/R08-privacy-security-ops.md) section 1.2, and the changes of section 3, in French and English.
- The policy separates "without an account" from "with an account", with every retention period of [D10](../../decisions/D10-privacy-deletion-retention.md).
- Files for the Apple label, the Google Play form and the review notes, and their test.
- Support page: three answers, for lost notes, sign-in trouble and deletion.
- `mobile/RELEASES.md`: the steps for the volunteers, an external TestFlight group, which Apple reviews once, and a closed test track on Play.
- The present texts stay visible until a date is written in one constant. The texts are merged with that date empty. Setting it is a pull request of one line, after delivery.
- A table in the project folder: each sentence, and the test or the ticket that makes it true. T40 checks it line by line on the finished apps.

## Definition of done

- Each retention period in the policy equals the constant in the code. A test compares them.

## Acceptance and verification

- `mobile/store/store.test.ts` extended.

## Product QA

QA: none. Texts only, approved by the owner after delivery.

## Likely work sites and reading

- `web/src/locales/*/privacyPolicy.json`, `web/src/app/support/`
- `mobile/store/app-privacy.md`, `data-safety.md`, `review-notes.md`, `mobile/RELEASES.md`

## Size and confidence drivers

Long, not difficult. The screens and the periods are already written in the design. T49 changes one sentence of the same
policy: the second to merge takes the other's text.
