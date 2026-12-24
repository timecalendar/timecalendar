# TimeCalendar server

The NestJS API. Setup, commands and the dev environment are in the
[root README](../README.md) and in [AGENTS.md](../AGENTS.md). This page is about
the local login server and deleting a calendar on request.

## The local login server

`pnpm worker up` starts a Keycloak for local work, next to Postgres and Redis,
with a mailbox and stand-ins for Google and Apple. Every checkout of the
computer uses the same one.

| Address                                               | What                                                 |
| ----------------------------------------------------- | ---------------------------------------------------- |
| `http://localhost:37293/realms/timecalendar`          | The issuer                                           |
| `http://localhost:37293/realms/timecalendar/account/` | A page to sign in to, before the apps have their own |
| `http://localhost:37293/admin/`                       | Administration, `admin` / `admin`                    |
| `http://localhost:37294`                              | Mailbox: every email the login server sends          |
| `http://localhost:37295`                              | Stand-ins for Google and Apple                       |

Everything about it lives in `server/keycloak/` and in the profile `login` of
`server/docker-compose.worker.yml`. All its passwords and secrets are throwaway
values.

> **Never copy the realm file to a real environment.** Its website client accepts
> any `http://` return address, because each checkout has its own origin. The real
> realms list their exact addresses.

### Sign in as alice

1. Run `pnpm worker up`. It does not wait for Keycloak, which answers about one
   minute later. The first run on a computer also downloads the images.
2. Open `http://localhost:37293/realms/timecalendar/account/` in a private window.
3. Sign in with one of the three methods, and sign out before the next one:
   - **Password**: `alice@example.test`, `timecalendar-local`.
   - **Google**: "Se connecter avec Google", then the button `alice@example.test`.
   - **Apple**: "Se connecter avec Apple", then the button `alice@example.test`.

All three open the same account. `node server/keycloak/check.mjs` does the same
without a browser and checks the other rules of the realm, in under a minute.

| Student              | Password             | State                                            |
| -------------------- | -------------------- | ------------------------------------------------ |
| `alice@example.test` | `timecalendar-local` | Google and Apple linked                          |
| `bob@example.test`   | `timecalendar-local` | Password only: use it to try linking             |
| `carol@example.test` | `timecalendar-local` | Address not confirmed: the email is in the mailbox |

The stand-ins can also play somebody else, with an address and an id of your
choice, and with an address Google or Apple says is not confirmed.

### Tokens for a test

`server/keycloak/tokens.mjs` signs a student in through the real pages and prints
the tokens the apps would receive. For example, the profile of a new student:

```sh
TOKEN=$(node server/keycloak/tokens.mjs --new | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:37293/realms/timecalendar/protocol/openid-connect/userinfo
```

| Option                              | Use                                                     |
| ----------------------------------- | ------------------------------------------------------- |
| `--email`, `--password`             | Who signs in. `alice` without it                        |
| `--method password\|google\|apple`  | How. `password` without it                              |
| `--client phone\|web`               | For which app. `phone` without it                       |
| `--new`                             | A new student, with a confirmed address                 |
| `--access-seconds`, `--idle-seconds` | Short sessions, in a new realm with a student of its own |
| `--drop-realm <name>`               | Removes such a realm                                    |
| `--reset-realm`                     | Puts the shared realm back as the file says             |

A test can import the same functions (`createRealm`, `createStudent`, `signIn`,
`refresh`, `dropRealm`). **The shared realm is for everybody**: make your own
student with `--new`, and your own realm for short sessions. Never change the
session lengths of the shared realm. Remove a realm you made with `--drop-realm`:
the script cannot know whether another test still uses it.

### From a phone

The issuer is `localhost` everywhere, so the phone must reach these ports under
the same name.

- **Android emulator or phone**: open the ports of Keycloak and of the stand-ins,
  then use the same addresses as on the computer. Do it again after each restart
  of the device.

  ```sh
  adb reverse tcp:37293 tcp:37293
  adb reverse tcp:37295 tcp:37295
  ```

- **iPhone simulator**: nothing to do, it shares the network of the Mac.

### The pages of TimeCalendar

The shared login server shows the plain pages of Keycloak. The pages and emails
of TimeCalendar come from [keycloak-theme](../keycloak-theme/README.md). To see
them, start a login server of your own:

```sh
pnpm --filter @timecalendar/keycloak-theme run login-server
```

The shared one does without them for two reasons: the theme takes minutes to
build, and its pages are drawn by the browser, so `check.mjs` and `tokens.mjs`,
which read them without one, cannot sign in there.

### Settings of each environment

None of these is secret. Nothing reads them at start, and an environment without
them works as before.

| Setting              | Local                                        | Preprod                                                      | Production                                                      |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------- |
| `OIDC_ISSUER`        | `http://localhost:37293/realms/timecalendar` | `https://sso.timecalendar.app/realms/timecalendarpreprod` | `https://sso.timecalendar.app/realms/timecalendarproduction` |
| `OIDC_AUDIENCE`      | `app`                                        | `app`                                                        | `app`                                                           |
| `KEYCLOAK_ADMIN_URL` | `http://localhost:37293`                     | `https://sso.timecalendar.app`                               | `https://sso.timecalendar.app`                                  |
| `OIDC_CLIENT_ID`     | `app`                                        | `app`                                                        | `app`                                                           |

- **Server**: the first three, in `src/config/constants.ts`.
- **Website**: `OIDC_ISSUER` and `OIDC_CLIENT_ID`, in `web/src/lib/oidc-env.ts`.
- **Phone**: the issuer follows the backend environment, and the client is
  `timecalendar-mobile`, in `mobile/src/config/oidc.ts`.

Locally, `worker.config.mjs` sets them. The deployment sets the values of preprod
and production, which are not there yet.

Two clients have a secret. The local values, for the settings that will hold them:

| Client             | Used by                              | Setting                        | Local value                            |
| ------------------ | ------------------------------------ | ------------------------------ | -------------------------------------- |
| `app`              | Website                              | `OIDC_CLIENT_SECRET`           | `timecalendar-local-web-secret`      |
| `account-deletion` | Server, to delete an account         | `KEYCLOAK_ADMIN_CLIENT_SECRET` | `timecalendar-local-deletion-secret` |

### Without it

The API, the website and the phone app never contact the login server at start.
To leave it out, for example offline or on a computer short of memory (it uses
up to 900 MB), run `TIMECALENDAR_LOGIN=off pnpm worker up`.

Only `pnpm worker up` starts the shared one. Never start or stop it with
`docker compose`: every checkout uses it, and a container started from your
checkout breaks when that folder goes away. For a login server to stop and
change as you like, start your own.

### Change it, or have your own

Keycloak reads `keycloak/realm/timecalendar.json` once, when its container is new.
After a merge that changes the file, `--reset-realm` applies it: every checkout
loses the students and sessions made since.

On a branch, use a login server of your own, on other ports and in a project of
its own:

```sh
export TIMECALENDAR_KEYCLOAK_PORT=38293 TIMECALENDAR_MAILBOX_PORT=38294 \
  TIMECALENDAR_STAND_INS_PORT=38295
docker compose -p my-login -f server/docker-compose.worker.yml up --detach keycloak
node server/keycloak/check.mjs
docker compose -p my-login --profile login down --volumes
```

`check.mjs`, `tokens.mjs` and `pnpm worker up` read the same three variables.

## Delete a calendar on request

Nothing the server exposes over HTTP deletes a calendar. Several devices can hold the same one, so removing it in an
app only takes it off that device. A calendar that nobody opens is deleted after 365 days. Before that, support deletes
one with a command, when the person asks for it in writing.

1. The person must hold the calendar. What shows it is the id or the token of the calendar, taken from a message they
   sent. The contact form of the apps adds the ids of all their calendars, so ask which one they mean when there are
   several. Never look an id or a token up in our database or logs for them: that would delete somebody else's calendar
   on a name, a school or an email address.
2. Open a terminal in a running server container, in the server's folder, and start the command:

   ```sh
   npm run calendar:delete
   ```

   On your machine, run `npm run build` first. The command uses the database of `DATABASE_URL`.

3. Paste the whole id or token when the command asks for it, one calendar at a time. Do not put it on the command line,
   where the shell would keep it.
4. Read the day the calendar was last opened. A recent day means that a device still uses it, perhaps not this
   person's: ask them before you go on.
5. Type `delete` to confirm. Any other answer deletes nothing.

The classes, the subject colours, the change log and the notification links of the calendar go with it, and nothing can
bring them back. A device that still holds the calendar no longer receives its changes.

What you paste does not show on the screen, and the command never prints the token, the id, the name or the school
address of the calendar. Do not copy the token into a ticket or a message.
