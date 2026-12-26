---
kind: decision
id: D08
status: approved
traces-to: [P01, P02, P05, P07, P09]
---

# D08: The web keeps data in IndexedDB, and leaves nothing behind unless asked

## Context and evidence

The web calendar keeps one block of text in `localStorage`. Two open tabs erase each other's changes,
and full storage fails without a word ([X03](../research/X03-web-store-and-parity.md)). Students use
library and school computers. Safari erases a site's storage after seven days of use without a visit.

Today's store lost about 40 of 80 edits made at the same time in two tabs. A prototype on IndexedDB,
run in Chromium, Firefox and WebKit, lost none, sent no batch twice, and kept the edits of an old tab
still running today's version. It needs a guard: with the library's default settings, an outdated tab
erases new fields, and a signed-out tab writes the account's data back.

## Choice

**Storage without an account:** IndexedDB through Dexie, one row per item. The old block is imported by
comparing it with the last import, at each start, and is never written. It is deleted only when a student signs out of
an account that its content was added to. A tab still running the old version loses nothing. A tab whose database is
outdated asks to reload.

**Signed in: one box decides, unticked by default.** "Rester connecté sur cet ordinateur".

| | Ticked | Unticked |
| --- | --- | --- |
| Account data | A database of its own in this browser | In memory only |
| Edits without network | Saved here, sent later, also after a restart | Kept while the page is open, with a warning before leaving |
| Session | 30 days without use | Ends with the browser, and after **12 hours at most, enforced by the server** |
| What this browser held before | Offered to the account by the sheet of [D04](D04-joining-and-leaving.md) | Left alone and hidden. The page says so before and after signing in. It returns after sign-out |

**One account at a time.** The database kept with the box ticked belongs to one person, until they sign out or
somebody removes it. When somebody else signs in, box ticked or not, the page shows nothing of either account but one
question: remove the first account's data, with the number of changes that are not in that account, or cancel. Data
that was set aside and never added is put back first. The same person who returns finds this database again, also
without the box, which only decides whether a browser starts to keep an account.

Both use the same code: every edit goes through one write function and one queue. Only the place where
the queue lives changes. A Web Lock makes one tab send at a time. **A page shows one calendar in its whole
life.** It decides when it opens. When this calendar must no longer be shown, the page empties itself for
good, says why, and its button loads it again.

**The session lives on our server.** The browser holds a random id in a cookie, `__Host-tc_session`
(`HttpOnly`, `Secure`, `SameSite=Lax`). A second cookie, `__Host-tc_person`, can be read by the page: the
fingerprint of the person, a number of this sign-in, and whether the box was ticked. It tells the page who is
signed in without asking our server, and gives no right. Both are set and cleared together. Signing out removes
the second one at once, and our server ends a session that arrives without it. The tokens stay in Redis,
encrypted. The web server adds the access token to each call to the API. Requests that change data are protected against cross-site forgery, and a
test fails if that protection disappears.

**Signing out** ends the session at Keycloak and in Redis, and erases the account's data. With the box ticked it also
erases what this browser held before and gave to the account, the old block included. Data that was not added comes back by
itself. The copy of data that was added can be put back instead, as on the phone. Unsent edits are sent first, or mentioned before confirming. Other tabs that keep nothing are
emptied too. The screen says so, without a number.

A page cannot close a tab that the student opened, so every other tab is told: it
empties its memory, lets go of the database and shows the signed-out page. The rows are cleared before the database
is removed, because an open tab can delay the removal but not the clearing.

**A tab that slept through all this can do no harm.** Each request names the account of the data it holds. The server
refuses it when the session belongs to somebody else ([D04](D04-joining-and-leaving.md)). The tab
empties itself, and asks the question above when it is loaded again. It does not wait for this answer: when it
wakes, it reads the second cookie.

Answers that hold account data carry `Cache-Control: no-store`.

## Options considered

| Option | Why not |
| --- | --- |
| Online only | Two ways of writing the same data, one for each state, and a refused edit in a lecture hall with poor Wi-Fi |
| Always keep a local copy | Leaves a timetable, notes and unsent edits on a library computer |
| Ask "is this computer yours?" on a page | One more page for everyone. A box on the page that already exists is enough |
| Tokens in the browser | An injected script could steal them. The current standard for browser apps strongly recommends a server session |
| Keep `localStorage` | Two tabs overwrite each other, and 5 MB is the ceiling |
| SQLite in the browser | About 500 kB more to download, and a second tab could not open the database in two of three browsers |
| TanStack DB, RxDB, Replicache | They bring a sync model of their own ([X03](../research/X03-web-store-and-parity.md), section 1.3) |

## Tradeoffs and consequences

- An edit made offline in Safari and never followed by a visit within Safari's limit is lost. The page
  says "pas encore envoyé".
- With the box unticked, a browser killed by the system loses edits not sent in the last seconds.
- Losing Redis signs web students out. Only what a page that keeps nothing had not sent yet is lost.
- Google and Apple stay signed in on a shared computer. We cannot close them, so the sign-out page
  says it.
- A page that keeps nothing is emptied when its session is over, and 12 hours after it opened at the latest. If
  it sleeps, that happens when it wakes. A session ended from another device is known only when our server answers.

## Approval

- D08: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D08-web-session-and-storage.md` body sha256 `5c631243d508`
- D08, amendment (one account at a time in a browser): approved by advisor (Claude Opus 5.6 xhigh,
  task web-parity-1-advisor-one-account-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence: review R6, round 2, in the
  [receipt](../delivery-receipt.md)
- D08, amendment (a page shows one calendar in its whole life, and a second cookie names the student): approved by advisor (Claude Opus 5.6 xhigh,
  task web-parity-1-advisor-after-round-3-attempt-2, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence: review R6, round 3, in the
  [receipt](../delivery-receipt.md)
