# Two phones on one account

The app without its screens, on a real server, a real login server and a real database.
It never runs in the normal test run: it needs `pnpm worker up`.

| File                            | What it proves                                                       |
| ------------------------------- | -------------------------------------------------------------------- |
| `two-phones.e2e-spec.ts`        | two phones share an account (its first lines say how)                |
| `phone-and-browser.e2e-spec.ts` | a phone and a browser, each with a repeating event, share an account |
| `restore.e2e-spec.ts`           | what is left after the database of the server is restored            |

The first two run each night on `main`, in two jobs of `ci-mobile-e2e.yml`. To see what the
browser did in a night that failed, download `phone-and-browser` from the run, then:

```sh
pnpm --filter @timecalendar/web exec playwright show-trace <the .zip>
```

## Rehearse a restore of the server

It needs `psql`, `pg_dump` and `pg_restore` of Postgres 14, the version of the server (`pg_dump --version`
says which one you have). A copy made by a newer `pg_dump` does not go back into this server: it sets
`transaction_timeout`, which Postgres 14 does not know. From the root of the repository:

```sh
pnpm worker up
node mobile/tools/two-phones/rehearse-restore.mjs            # the three, about a minute
node mobile/tools/two-phones/rehearse-restore.mjs forgotten  # one of them
```

**The local database of this checkout goes back in time.** What you typed in it while a
rehearsal ran is gone. The script refuses any other database.

| Name        | What it plays                                                                            |
| ----------- | ---------------------------------------------------------------------------------------- |
| `ahead`     | two phones went further than the copy, one of them in airplane mode                      |
| `twice`     | a phone stayed closed during two restores, the second from a newer copy or from the same |
| `forgotten` | nobody runs the command of support after the restore, then somebody runs it late         |

Each one takes a copy with `pg_dump`, types on the phones, restores the copy, runs
`support new-epoch` as `server/README.md` says (not in `forgotten`), and opens the phones
again. It prints what it expected and what it found, and a difference is a `RED` line that
ends the command with an error. It checks that:

- the server had each edit before the restore, or the edit waited on its phone;
- the command, and nothing else, gave every account its new epoch;
- both phones and the server hold the items of one table, field by field, and no other;
- every text that was typed is there, or is offered back, or has a line that says why not.

If the backend restarts in the middle (`.worker/backend.log` says so), a phone waits in
vain: run it again. A run that was killed can leave a database whose name ends with
`_restored_` or `_before_` and 8 characters: drop it by hand.

## What is lost, and accepted

The scripts expect these, with the reason on the line. Decisions
[D02](../../../docs/projects/cloud-sync/decisions/D02-conflict-rules.md) and
[D11](../../../docs/projects/cloud-sync/decisions/D11-restore-pause-versions.md) explain them.

- An item deleted after the copy comes back: the copy does not know the deletion.
- Two phones held different values of one field: the first that comes back decides, and the
  other value is not offered.
- A calendar added after the copy is refused until the student adds it again.
- Without the command, a value written since the restore can be replaced.
- Without the command, once the server has written as much as it lost, a phone notices
  nothing. It says that all is up to date and keeps showing texts that the account does not
  have. They leave the phone later, without an offer (D02, loss 14).
