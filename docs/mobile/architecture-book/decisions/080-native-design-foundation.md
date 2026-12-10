# 080 — Inset-grouped surfaces, route presets and platform-split sheet headers

## Status

Accepted (2026-12-10, Native UX Wave 1B).

## Context

Design-layer lists painted the inverse of iOS `insetGrouped`: a white (`background`) canvas with
cold grey (`backgroundElement`) cards, while the SwiftUI `Form` in Settings draws a grey canvas
with white cards. Android grouped rows were M3 segments with no dividers, `ErrorNotice` was a
neutral grey card, `GlassSurface` degraded to an unstyled `View`, and every modal editor chose its
own `presentation` and header buttons. Wave 2 rebuilds the editors and the event details screen on
these pieces, and its decisions are fixed: editors open as `sheetRoute({ detent: "large",
android: "modal" })`, screen menus are a header `•••`, and the iOS 26 confirm button is
`variant="prominent"` on `primaryStrong`.

`<Stack.Toolbar.Button>` in expo-router ~58 cannot carry an Android header: its Android native
renders `null` without an image source, cannot render a text label, ignores `variant`, and hosts
Compose in an unseeded `Host`.

## Decision

- **Surfaces.** `RootPage surface="grouped"` paints `backgroundGrouped` (#F2F2F7 / #000) and
  provides `PageSurfaceContext`; `useListPalette()` then returns `surfaceGrouped` cards (#FFF /
  #1C1C1E). `surface="plain"` (the default) keeps the white / black canvas and the
  `backgroundElement` card, so forms and detail pages are unchanged. Android cards stay M3
  `surfaceContainer` with `outlineVariant` dividers on the theme `background` canvas, because the
  root Stack paints the Android header with `background`.
- **Card geometry.** A grouped card is continuous: 24pt squircle on iOS 26 (10pt before), 28dp
  on Android, square inner corners, and an inset divider under every row but the last on both
  platforms. `ListCell` draws the same card for a caller-owned control.
- **Routes.** `pageRoute`, `sheetRoute` and `modalRoute` in `@/components/chrome` are the only
  presentation presets.
- **Headers.** `SheetHeader` (Cancel / Save / optional menu) and `HeaderToolbar` (icon actions,
  `•••` menu) render `<Stack.Toolbar>` items on iOS and Compose M3 controls in a
  `SeededComposeHost` as `headerLeft` / `headerRight` on Android. `useHeaderActions` gains
  `prominent` for a screen's confirm action.

Rejected: grouped as the `RootPage` default (forms would lose their field boxes against the grey
canvas); an M3 `surface` canvas on Android (a seam under the `background` header);
`<Stack.Toolbar.Button>` on Android (above).

## Consequences

- A grouped list screen must pass `surface="grouped"`; Activity, Changelog, Hidden events,
  Personal events and the school-group picker do.
- `ListRowSeparator` now draws on Android too, so plain virtualized lists get M3 dividers.
- `ErrorNotice` text rides `onErrorSurface` on the `errorSurface` wash, verified over every page
  surface in `contrast.ts` (its action link is not verified inside a dark grouped card).
- `SwipeableRow` actions are custom accessibility actions of the wrapped `ListRow`.

## Revisit if

- expo-router's Android `Stack.Toolbar` renders text buttons and menus in a seeded host.
- The root Stack header moves to an M3 `surface` color on Android.
