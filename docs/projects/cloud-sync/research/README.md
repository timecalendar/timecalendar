# Research index

Evidence for the cloud sync project. Every file dates its checks and marks what was observed, inferred or not checked. Code was read at `02f4ed27` (`origin/main`).

This repository is public, so private products are not named here. "The sister app" and `<sister-app>` in a path stand for the private
app that already has phone sign-in and a restore drill; its files are easy to find in the `platform` repository.

**If you read only three:** [X01](X01-protocol-spike.md) (does it work), [R10](R10-gap-hunt.md) (what the other reports got wrong), [R09](R09-contrarian.md) (why not to build it).

## Reports

| File | Question | Main finding |
| --- | --- | --- |
| [R01](R01-idiomatic-sync.md) | How do mature products sync a small set of personal data? | Local database first, a saved queue of changes, a cursor from the server, deletion markers. Send changed fields only: whole records lose edits |
| [R02](R02-engines.md) | Buy an engine or build? | Build a small protocol. Every engine leaves us the hard parts: conflicts, first sign-in, deletion |
| [R03](R03-client-data.md) | What does each app store today? | Seven kinds of records. Hidden events and exam marks are one blob each and must become rows first |
| [R04](R04-backend.md) | What do we build in the backend? | One generic record table, one endpoint, a counter per account, a guarded account deletion |
| [R05](R05-auth.md) | How does a student sign in and stay signed in? | Keycloak's page in the system browser, a realm of our own, 365 days without use |
| [R06](R06-edge-cases.md) | What can go wrong? | 92 cases and nine rules that remove most of them |
| [R07](R07-product.md) | What does the student see and read? | One quiet row in Settings, with French and English copy |
| [R08](R08-privacy-security-ops.md) | Is it lawful, safe and operable? | Yes with an explicit opt-in. Ten published statements must change on the same day |
| [R09](R09-contrarian.md) | Why should we not build it? | Thin demand, permanent duties. Ship the local improvements first, and set stop criteria now |
| [R10](R10-gap-hunt.md) | What did the nine reports miss or contradict? | The common merge rule loses data. Lists 39 disagreements and 15 decisions that are hard to change later |
| [R11](R11-testing-rollout.md) | How do we test and release it? | Most of it in pull requests. 20 steps need the owner |

## Simulated interviews

Invented by three different models. They show unclear words and missing cases, never demand.

| File | Written by |
| --- | --- |
| [S01](S01-interviews-opus.md) | Claude Opus 5.6 |
| [S02](S02-interviews-gpt.md) | GPT-6.2-sol |
| [S03](S03-interviews-gemini.md) | Gemini 4 Neon |

## Spikes (code that ran)

| File | Question | Answer |
| --- | --- | --- |
| [X01](X01-protocol-spike.md) | Does a small protocol of our own converge? | Yes: 6,593 random scripts without a failure, about 350 lines, on real Postgres and SQLite |
| [X02](X02-event-identity.md) | Can an edit find its class again after the school changes the feed? | Yes, if the edit keeps a copy of the class. The id alone is not enough |
| [X03](X03-web-store-and-parity.md) | How should the web store data? | IndexedDB through Dexie, one record per item, rules shared with the phone |
| [X04](X04-keycloak-spike.md) | What does a real Keycloak 26.8.4 do? | Exact session, token and deletion settings, tested |
| [X05](X05-mobile-capture-spike.md) | How does the real phone app record changes? | About 1,100 to 1,300 lines for all kinds, one transaction per page |
| [X06](X06-disputed-rules.md) | Which of the disputed rules survive the same judge? | Last typed wins, per field, and a queue of field names with ids and times: 7,100 random scripts without a failure, 3 of 79 hand-written ones, all three explained |
| [X07](X07-two-devices.md) | Can two phones react to each other on the CI runner? | Yes on Android: two emulators, the server and Keycloak on one runner, 6 plays out of 6. Keycloak also starts on the Mac runner |
| [X08](X08-real-login-preprod.md) | Does a session of the real login server end at its idle limit? | Yes: a use restarts the clock, an unused one is refused, and a revoked one ends at once |

## Designs, written to compete

| File | Point of view |
| --- | --- |
| [C01](C01-design-smallest.md) | The fewest moving parts |
| [C02](C02-design-textbook.md) | What a mobile sync engineer would expect |
| [C03](C03-design-student-first.md) | The student's experience decides |
| [C04](C04-design-existing-engine.md) | Built on an engine. Its own verdict: the engine loses |

## Attacks on the designs

| File | By |
| --- | --- |
| [A01](A01-attack-by-smallest.md) | The author of C01, against C02 and C03 |
| [A02](A02-attack-by-textbook.md) | The author of C02, against C01 and C03 |
| [A03](A03-attack-by-student-first.md) | The author of C03, against C01 and C02 |
| [A04](A04-attack-independent.md) | A different model, against all four |

## Checks

| File | By |
| --- | --- |
| [V01](V01-coordinator-checks.md) | The planning agent: the claims that carry the most weight, checked again |
| [V02](V02-design-review-gpt.md) | GPT-6.2-sol, review of the design and the decisions as they stood on 2026-12-23. 18 findings, 4 of them blocking |
| [V03](V03-design-review-gemini.md) | Gemini 4 Neon, the same documents, without seeing V02. 12 findings, 4 of them blocking |

Both reviews describe an earlier state of the design. Where they disagree with [design.md](../design.md), the design is
right.
