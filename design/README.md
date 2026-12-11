# @timecalendar/design

The TimeCalendar web design system, consumed by `web/` as TypeScript source
(`workspace:*`, no build step):

| Import                            | What it holds                                                             |
| --------------------------------- | ------------------------------------------------------------------------- |
| `@timecalendar/design`            | Everything below                                                          |
| `@timecalendar/design/components` | Presentational components (`AppButton`, `PageHeader`, `ResponsiveSheet`…) |
| `@timecalendar/design/theme`      | The MUI theme (`--tc-*` CSS variables) and its augmentation               |
| `@timecalendar/design/tokens`     | Design tokens, light and dark                                             |
| `@timecalendar/design/color`      | Contrast helpers and the OKLCH event appearance shared with mobile        |
| `@timecalendar/design/locales`    | The `design` translation namespace (French reference, English)            |
| `@timecalendar/design/fonts.css`  | The bundled Plus Jakarta Sans and DM Mono font faces                      |

React, React DOM, MUI, Emotion, react-i18next and sonner are peer dependencies:
the app provides them, and its Vite config dedupes them so both sides share one
copy. The components read the `design` namespace through `useTranslation`, so
the app registers `designLocales` with its i18next instance.

The stories live next to the components and render in the app's Storybook
(`pnpm --filter @timecalendar/web run storybook`).

## Scripts

| Script                    | What it does                                   |
| ------------------------- | ---------------------------------------------- |
| `format` / `format:check` | Oxfmt                                          |
| `lint` / `lint:check`     | Oxlint (type-aware)                            |
| `typecheck`               | TypeScript 7 `--noEmit`                        |
| `test` / `test:watch`     | Vitest (jsdom): contrast, theme and components |
