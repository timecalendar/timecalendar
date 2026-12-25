# @timecalendar/keycloak-theme

The pages and emails of the login service (Keycloak), in the look and words of
TimeCalendar: sign-in, sign-up, address check, new password, linking Google or
Apple, errors and sign-out. French and English, light and dark, phone first.

The approved texts are in
[screens.md](../docs/projects/cloud-sync/screens.md), section "Signing in with
an email address". Change them there first. Pictures of every page
and email: [login-pages](../docs/projects/cloud-sync/login-pages).

## How it works

[Keycloakify](https://docs.keycloakify.dev) turns the React pages into a theme
file (`.jar`) that Keycloak loads.

| Folder                 | What it holds                                                             |
| ---------------------- | ------------------------------------------------------------------------- |
| `src/login/pages`      | One file per page. `index.ts` says which page of Keycloak each one draws  |
| `src/login/components` | The parts that pages share, on top of `@timecalendar/design`              |
| `src/login/i18n.ts`    | Every text of the pages, ours and the ones of Keycloak that we reword     |
| `src/login/lib`        | Small rules: way back to the app, page that reloads itself, provider name |
| `src/login/testing`    | Every state of every page, used by the stories and the tests              |
| `src/email`            | The emails, HTML and text, with their texts in `messages`                 |

- **Pages that the realm never shows** (codes, passkeys, terms) keep the look of
  Keycloakify: see `OtherPage.tsx`. Draw them before you switch such a feature on.
- **The way back**: a page without a return address from Keycloak uses the one
  that the app gave at the start, only when it is an address of ours. A dead
  link of an email gives none: it can be open on another device. The app
  receives `error=access_denied` and must read it as a cancelled sign-in. When
  Apple answers and the tab showed no page before, only the base URL of the
  client is left: the website has one, the phone app does not.
- **The waiting page** reloads itself when the student comes back to it. The
  banner that Keycloak then shows is reworded.
- **Straight apostrophes** (`'`) disappear from the texts of Keycloak: write `’`.
  A test checks it.

`src/kc.gen.tsx` is written by Keycloakify. Commit it, never edit it.

## Work on it

```sh
pnpm --filter @timecalendar/keycloak-theme run storybook     # port 6007
```

Storybook needs no Keycloak. Each story is a page in one state and one language;
the theme follows the browser.

To use the pages for real, start a login server of your own with the theme. It
needs Docker and nothing else:

```sh
pnpm --filter @timecalendar/keycloak-theme run login-server
pnpm --filter @timecalendar/keycloak-theme run login-server down
```

It has the students of [the shared one](../server/README.md) and its own ports:
39293 (Keycloak), 39294 (mailbox), 39295 (Google and Apple). Run it again after a
change. The one that `pnpm worker up` starts keeps the pages of Keycloak.

## Scripts

| Script                    | What it does                                                                  |
| ------------------------- | ----------------------------------------------------------------------------- |
| `format` / `format:check` | Oxfmt                                                                         |
| `lint` / `lint:check`     | Oxlint (type-aware)                                                           |
| `typecheck`               | TypeScript 7 `--noEmit`                                                       |
| `test`                    | Vitest: pages, texts in both languages, emails                                |
| `storybook`               | Storybook on port 6007                                                        |
| `test-storybook`          | Every story on phone and desktop, light and dark, with an accessibility check |
| `build-keycloak-theme`    | The theme file in `dist_keycloak/`. Needs Java and Maven                      |

`test-storybook` reads the result of `build-storybook`: run that one first.

## Release

The workflow [keycloak-theme.yml](../.github/workflows/keycloak-theme.yml) checks
every pull request that touches the theme. On `main`, it also publishes the image
`ghcr.io/timecalendar/keycloak-theme:main-<commit>` and prints its digest in the
summary of the run. The image holds one file and no program. The image of the
login service copies it by digest:

```dockerfile
COPY --from=ghcr.io/timecalendar/keycloak-theme@sha256:<digest> \
  /timecalendar-keycloak-theme.jar /opt/keycloak/providers/
```

Then the realm needs `loginTheme` and `emailTheme` set to `timecalendar`. The
name of the sender of the emails is a setting of the realm too.
