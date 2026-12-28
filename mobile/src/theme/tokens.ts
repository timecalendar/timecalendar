import { Platform } from "react-native"

export const Colors = {
  light: {
    text: "#000000",
    background: "#ffffff",
    backgroundGrouped: "#F2F2F7",
    surfaceGrouped: "#ffffff",
    backgroundSheet: "#F2F2F7",
    surfaceSheet: "#ffffff",
    selectedSheet: "#E0E1E6",
    separatorSheet: "#C6C6C8",
    backgroundElement: "#F0F0F3",
    backgroundSelected: "#E0E1E6",
    // The countdown pill: it stands out on a card and on the canvas.
    badgeNeutral: "#E0E1E6",
    textSecondary: "#60646C",
    textTertiary: "#3C3C434D",
    primary: "#E91E63",
    primaryStrong: "#C2185B",
    actionText: "#C2185B",
    onPrimary: "#ffffff",
    primarySoft: "#E91E631F",
    onPrimarySoft: "#AD1457",
    positive: "#146C43",
    positiveSoft: "#146C431C",
    warning: "#AD4E00",
    warningSoft: "#AD4E001C",
    informational: "#0B57D0",
    informationalSoft: "#0B57D01C",
    destructive: "#B3261E",
    destructiveAction: "#D70015",
    destructiveSoft: "#B3261E1C",
    destructiveStrong: "#D32F2F",
    onDestructive: "#ffffff",
    error: "#B3261E",
    errorSurface: "#FF3B301F",
    onErrorSurface: "#8C1D18",
    homeHero: "#FCE4EC",
    homeHeroDate: "#AD1457",
    logoSurface: "#ffffff",
    separator: "#C6C6C8",
    calendarCanvas: "#ffffff",
    calendarChrome: "#FAFAFB",
    calendarGridLine: "#E5E6EC",
    calendarTodayColumn: "#E91E6308",
    calendarDate: "#181B22",
    calendarWeekday: "#646A78",
    ripple: "#0000001F",
    tabBarFrost: "#FFFFFF9E",
    tabBarRim: "#0000001A",
    outline: "#7C7F87",
    scrim: "#00000066",
  },
  dark: {
    text: "#ffffff",
    background: "#000000",
    backgroundGrouped: "#000000",
    surfaceGrouped: "#1C1C1E",
    backgroundSheet: "#1C1C1E",
    surfaceSheet: "#2C2C2E",
    selectedSheet: "#3A3A3C",
    separatorSheet: "#444446",
    backgroundElement: "#212225",
    backgroundSelected: "#2E3135",
    badgeNeutral: "#3A3D42",
    textSecondary: "#B0B4BA",
    textTertiary: "#EBEBF54D",
    primary: "#FF4081",
    primaryStrong: "#C2185B",
    actionText: "#FF4081",
    onPrimary: "#ffffff",
    primarySoft: "#FF40811F",
    onPrimarySoft: "#FF80AB",
    positive: "#7EE2A8",
    positiveSoft: "#7EE2A826",
    warning: "#FFCC66",
    warningSoft: "#FFCC6626",
    informational: "#A8C7FA",
    informationalSoft: "#A8C7FA26",
    destructive: "#FFB4AB",
    destructiveAction: "#FF6961",
    destructiveSoft: "#FFB4AB26",
    destructiveStrong: "#D32F2F",
    onDestructive: "#ffffff",
    error: "#FFB4AB",
    errorSurface: "#FF453A33",
    onErrorSurface: "#FFDAD6",
    homeHero: "#321824",
    homeHeroDate: "#FF80AB",
    logoSurface: "#ffffff",
    separator: "#38383A",
    calendarCanvas: "#0B0C0F",
    calendarChrome: "#101216",
    calendarGridLine: "#1E212A",
    calendarTodayColumn: "#FF40810C",
    calendarDate: "#E5E7EE",
    calendarWeekday: "#8C92A1",
    ripple: "#FFFFFF1F",
    tabBarFrost: "#38383CAD",
    tabBarRim: "#FFFFFF29",
    outline: "#80838D",
    scrim: "#00000099",
  },
} as const

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark

/**
 * WCAG-AA contrast pairs — the documented foreground-on-background pairings the
 * DoD's manual color-contrast review checks rendered screens against (design D5).
 * AA is 4.5:1 for body / 3:1 for large text (titles ≥ 18.66px bold or ≥ 24px) and
 * UI components. `src/theme/theme.test.tsx` computes every opaque pair below against
 * its floor, so a pair added here needs a row in `documentedContrastPairs`
 * (`src/theme/contrast.ts`, also drawn by the `design-tokens--contrast-pairs`
 * gallery story). Which
 * token lands on which background at a given site stays a manual review (the same
 * authorial-intent gap that keeps the heading role in ThemedText, not in lint).
 *
 *   LIGHT scheme
 *   - text            on background          #000 on #fff   → 21.00:1 (AAA)
 *   - text            on backgroundElement   #000 on #F0F0F3 → 18.46:1 (AAA)
 *   - text            on backgroundSelected  #000 on #E0E1E6 → 16.08:1 (AAA)
 *   - textSecondary   on background          #60646C on #fff → 5.94:1 (AA)
 *   - textSecondary   on backgroundElement   #60646C on #F0F0F3 → 5.22:1 (AA)
 *
 *   DARK scheme
 *   - text            on background          #fff on #000   → 21.00:1 (AAA)
 *   - text            on backgroundElement   #fff on #212225 → 15.91:1 (AAA)
 *   - text            on backgroundSelected  #fff on #2E3135 → 13.07:1 (AAA)
 *   - textSecondary   on background          #B0B4BA on #000 → 10.08:1 (AAA)
 *   - textSecondary   on backgroundElement   #B0B4BA on #212225 → 7.64:1 (AAA)
 *
 *   CALENDAR (Notion / Cron editorial surfaces)
 *   - calendarDate    on calendarChrome   #181B22 on #FAFAFB → 16.52:1 (light, AAA)
 *   - calendarDate    on calendarChrome   #E5E7EE on #101216 → 15.17:1 (dark, AAA)
 *   - calendarWeekday on calendarChrome   #646A78 on #FAFAFB →  5.20:1 (light, AA)
 *   - calendarWeekday on calendarChrome   #8C92A1 on #101216 →  6.02:1 (dark, AA)
 *   - calendarWeekday on calendarCanvas   #646A78 on #ffffff →  5.42:1 (light, AA)
 *   - calendarWeekday on calendarCanvas   #8C92A1 on #0B0C0F →  6.28:1 (dark, AA)
 *   - actionText      on calendarChrome   #C2185B on #FAFAFB →  5.63:1 (light, AA)
 *   - actionText      on calendarChrome   #FF4081 on #101216 →  5.63:1 (dark, AA)
 *   - primary         on calendarCanvas   #E91E63 on #ffffff →  4.35:1 (light, UI ✅)
 *   - primary         on calendarCanvas   #FF4081 on #0B0C0F →  5.87:1 (dark, UI ✅)
 *   - primary         on calendarChrome   #E91E63 on #FAFAFB →  4.17:1 (light, UI ✅)
 *   - primary         on calendarChrome   #FF4081 on #101216 →  5.63:1 (dark, UI ✅)
 *   - text            on calendarChrome   #000 on #FAFAFB    → 20.13:1 (light, AAA)
 *   - text            on calendarChrome   #fff on #101216    → 18.75:1 (dark, AAA)
 *   - calendarGridLine & calendarTodayColumn: decorative structural/wash tones
 *     (hairlines and 3–5% today column tint), exempt from 3:1.
 *
 *   HOME HERO
 *   - text on homeHero             #000 on #FCE4EC → 17.45:1 (light, AAA)
 *   - homeHeroDate on homeHero #AD1457 on #FCE4EC → 5.79:1 (light, AA)
 *   - text on homeHero             #fff on #321824 → 16.26:1 (dark, AAA)
 *   - homeHeroDate on homeHero #FF80AB on #321824 → 6.91:1 (dark, AA)
 *
 *   BRAND (pink) — `primary` is the Flutter brand hue, re-verified for this change.
 *   The brand has TWO usable tones; which one a site uses is the load-bearing rule:
 *   - `primary` light = #E91E63 (the Flutter `Colors.pink` identity tone) is an
 *     ACCENT / TINT only — a foreground accent or a large/UI element on `background`,
 *     NOT a fill carrying white body text:
 *       #E91E63 on background  #E91E63 on #fff → 4.35:1  (large/UI ✅ 3:1 bar; body ❌)
 *       white   on #E91E63                     → 4.35:1  (large/UI ✅; body ❌ < 4.5)
 *   - White text on a brand fill (a button label, a primary surface carrying text)
 *     MUST ride the darker shade700 `primaryStrong` #C2185B — the bright identity
 *     pink fails body AA. The fill carries `onPrimary` (#ffffff) as its label:
 *       onPrimary on primaryStrong  #fff on #C2185B → 5.87:1  (body ✅, both schemes)
 *       primaryStrong on background  #C2185B on #fff → 5.87:1  (light, UI ✅)
 *       primaryStrong on background  #C2185B on #000 → 3.58:1  (dark, large/UI ✅ 3:1)
 *   - `primary` dark = #FF4081 (the lighter pink accent) so the brand reads on the
 *     dark background (#C2185B on #000 is only 3.58:1 — large-only):
 *       #FF4081 on background  #FF4081 on #000 → 6.30:1  (body ✅)
 *   - `actionText` selects the AA body-text brand tone for each scheme:
 *       actionText on background #C2185B on #fff → 5.87:1  (light, body ✅)
 *       actionText on background #FF4081 on #000 → 6.30:1  (dark, body ✅)
 *       actionText on backgroundElement #C2185B on #F0F0F3 → 5.16:1  (light, body ✅)
 *       actionText on backgroundElement #FF4081 on #212225 → 4.78:1  (dark, body ✅)
 *
 *   BRAND WASH — `onPrimarySoft` is the label on the translucent `primarySoft`
 *   wash (the brand Badge). The wash is composited over the surface it sits on
 *   before the ratio is computed (`over` in `documentedContrastPairs`):
 *   - onPrimarySoft light #AD1457 on primarySoft over background        → 5.79:1 (body ✅)
 *   - onPrimarySoft light #AD1457 on primarySoft over backgroundElement → 5.10:1 (body ✅)
 *   - onPrimarySoft light #AD1457 on primarySoft over homeHero          → 4.88:1 (body ✅)
 *   - onPrimarySoft dark  #FF80AB on primarySoft over background        → 8.11:1 (body AAA)
 *   - onPrimarySoft dark  #FF80AB on primarySoft over backgroundElement → 5.90:1 (body ✅)
 *   - onPrimarySoft dark  #FF80AB on primarySoft over homeHero          → 5.89:1 (body ✅)
 *   The same wash marks the picked row of the Android choice dialog:
 *   - text on primarySoft over background → 17.45:1 (light), over backgroundElement
 *     → 13.89:1 (dark), body AAA
 *   - actionText (the picked circle) on the same → 4.88:1 light / 4.17:1 dark (UI ✅)
 *   - onPrimarySoft (an action under the answer) on the same → 5.79:1 light / 5.90:1
 *     dark, and 4.77:1 / 4.75:1 while Material draws its touch over it (body ✅)
 *
 *   GROUPED SURFACES — the iOS inset-grouped hierarchy (UIKit
 *   systemGroupedBackground / secondarySystemGroupedBackground): a grey canvas
 *   carrying white cards in light, a black canvas carrying #1C1C1E cards in dark.
 *   `RootPage surface="grouped"` paints `backgroundGrouped`; ListRow / ListCell
 *   cards on it paint `surfaceGrouped` (Android keeps its M3 surfaceContainer).
 *   - text on backgroundGrouped #000 on #F2F2F7 → 18.82:1 / #fff on #000 → 21:1
 *   - textSecondary on backgroundGrouped #60646C on #F2F2F7 → 5.32:1 (light, AA)
 *   - text on surfaceGrouped #000 on #fff → 21:1 / #fff on #1C1C1E → 17.01:1
 *   - textSecondary on surfaceGrouped #60646C on #fff → 5.94:1 / #B0B4BA on #1C1C1E → 8.17:1
 *   - actionText on surfaceGrouped → 5.87:1 light / 5.11:1 dark (body ✅)
 *   - outline on surfaceGrouped → 4.01:1 light / 4.50:1 dark (UI ✅)
 *   - destructive, error, positive, informational, onPrimarySoft: rows in contrast.ts
 *
 *   SHEET SURFACES: the same hierarchy inside a sheet of iPhone. In dark the system
 *   lifts a sheet above the page behind it, so each grey is one step lighter than
 *   on a grouped page; in light the two are the same. `RootPage surface="sheet"`
 *   paints `backgroundSheet`, its cards `surfaceSheet`, a pressed row
 *   `selectedSheet` and the line between two rows `separatorSheet`.
 *   - text on backgroundSheet → 18.82:1 light / 17.01:1 dark (body AAA)
 *   - textSecondary on backgroundSheet → 5.32:1 light / 8.17:1 dark (body ✅)
 *   - text on surfaceSheet → 21:1 light / 13.94:1 dark (body AAA)
 *   - textSecondary on surfaceSheet → 5.94:1 light / 6.69:1 dark (body ✅)
 *   - outline on surfaceSheet → 4.01:1 light / 3.68:1 dark (UI ✅)
 *   - actionText on surfaceSheet → 5.87:1 light / 4.18:1 dark: UI only. Words in
 *     the brand pink do not go on the card of a sheet; `onPrimarySoft` is the pink
 *     that carries words there (5.23:1 dark on its wash).
 *   - onPrimarySoft on surfaceSheet → 6.97:1 light / 5.92:1 dark (body ✅)
 *   - onPrimarySoft on selectedSheet → 5.33:1 light / 4.82:1 dark (body ✅)
 *
 *   ERROR SURFACE — the ErrorNotice wash: iOS systemRed at 12% (light, #FF3B30)
 *   and 20% (dark, #FF453A), composited over the page before the ratio is taken.
 *   `onErrorSurface` carries the notice copy, `error` its warning glyph (3:1 UI):
 *   - onErrorSurface light #8C1D18 on errorSurface over background → 7.74:1 (body AAA)
 *   - onErrorSurface light on errorSurface over backgroundGrouped → 7.01:1 (body ✅)
 *   - onErrorSurface dark  #FFDAD6 on errorSurface over background → 13.44:1 (body AAA)
 *   - onErrorSurface dark on errorSurface over surfaceGrouped → 10.41:1 (body AAA)
 *   - error on errorSurface over background → 5.55:1 light / 10.23:1 dark (UI ✅)
 *   - actionText on errorSurface over background → 4.99:1 light / 5.21:1 dark,
 *     over backgroundGrouped 4.52:1 light (body ✅). A notice's action link is
 *     NOT verified over surfaceGrouped in dark (4.04:1): a notice sits on the
 *     page canvas, never inside a grouped card.
 *
 *   ERROR (WCAG luminance recomputed for error surfaces):
 *   - error light on background #B3261E on #fff → 6.54:1 (body AA)
 *   - error light on backgroundElement #B3261E on #F0F0F3 → 5.75:1 (body AA)
 *   - error dark on background #FFB4AB on #000 → 12.37:1 (body AAA)
 *   - error dark on backgroundElement #FFB4AB on #212225 → 9.37:1 (body AAA)
 *
 *   DESTRUCTIVE
 *   - destructive light #B3261E on background #fff → 6.54:1 (body ✅)
 *   - destructive dark #FFB4AB on background #000 → 12.37:1 (body AAA)
 *   - destructive light #B3261E on backgroundElement #F0F0F3 → 5.75:1 (body ✅)
 *   - destructive dark #FFB4AB on backgroundElement #212225 → 9.37:1 (body AAA)
 *   - `destructiveAction` is the label of an action that deletes, on iPhone. Read it
 *     through `useDestructiveTextColor()`. It is the red that the system itself
 *     draws under Increase Contrast, so it has no second value for that setting:
 *       destructiveAction light #D70015 on background / surfaceGrouped / surfaceSheet #fff → 5.38:1 (body ✅)
 *       destructiveAction light #D70015 on backgroundGrouped / backgroundSheet #F2F2F7 → 4.82:1 (body ✅)
 *       destructiveAction light #D70015 on backgroundElement #F0F0F3 → 4.73:1 (body ✅)
 *       destructiveAction dark #FF6961 on background / backgroundGrouped #000 → 7.44:1 (body AAA)
 *       destructiveAction dark #FF6961 on surfaceGrouped / backgroundSheet #1C1C1E → 6.03:1 (body ✅)
 *       destructiveAction dark #FF6961 on surfaceSheet #2C2C2E → 4.94:1 (body ✅)
 *       destructiveAction dark #FF6961 on backgroundElement #212225 → 5.64:1 (body ✅)
 *   - Solid destructive fill (swipe actions) mirrors `primaryStrong`/`onPrimary`:
 *     `onDestructive` (#fff) on `destructiveStrong` (#D32F2F) → 4.98:1 (body ✅, both schemes);
 *     `destructiveStrong` on `background` → 4.98:1 light / 4.22:1 dark (UI ✅);
 *     `destructiveStrong` on `backgroundGrouped` → 4.46:1 light / 4.22:1 dark (UI ✅).
 *
 *   OUTLINE — the input / control boundary stroke (WCAG 1.4.11, 3:1 UI bar):
 *   - outline light #7C7F87 on background #fff → 4.01:1 (UI ✅)
 *   - outline light #7C7F87 on backgroundElement #F0F0F3 → 3.52:1 (UI ✅)
 *   - outline light #7C7F87 on backgroundSelected #E0E1E6 → 3.07:1 (UI ✅)
 *   - outline dark #80838D on background #000 → 5.55:1 (UI ✅)
 *   - outline dark #80838D on backgroundElement #212225 → 4.20:1 (UI ✅)
 *   - outline dark #80838D on backgroundSelected #2E3135 → 3.45:1 (UI ✅)
 *
 *   STATUS
 *   - positive light #146C43 on background #fff → 6.45:1 (body ✅)
 *   - positive light #146C43 on backgroundElement #F0F0F3 → 5.67:1 (body ✅)
 *   - positive dark #7EE2A8 on background #000 → 13.33:1 (body ✅)
 *   - positive dark #7EE2A8 on backgroundElement #212225 → 10.10:1 (body ✅)
 *   - positive on positiveSoft over surfaceGrouped → 5.49:1 light / 7.59:1 dark (body ✅)
 *   - warning light #AD4E00 on background #fff → 5.43:1 (body ✅)
 *   - warning light #AD4E00 on backgroundElement #F0F0F3 → 4.78:1 (body ✅)
 *   - warning light #AD4E00 on surfaceGrouped #fff → 5.43:1 (body ✅)
 *   - warning dark #FFCC66 on background #000 → 14.08:1 (body ✅)
 *   - warning dark #FFCC66 on backgroundElement #212225 → 10.67:1 (body ✅)
 *   - warning dark #FFCC66 on surfaceGrouped #1C1C1E → 11.41:1 (body ✅)
 *   - warning on warningSoft over surfaceGrouped → 4.66:1 light / 7.98:1 dark (body ✅)
 *   - informational light #0B57D0 on background #fff → 6.39:1 (body ✅)
 *   - informational light #0B57D0 on backgroundElement #F0F0F3 → 5.61:1 (body ✅)
 *   - informational dark #A8C7FA on background #000 → 12.21:1 (body ✅)
 *   - informational dark #A8C7FA on backgroundElement #212225 → 9.25:1 (body ✅)
 *   - informational on informationalSoft over surfaceGrouped → 5.41:1 light / 7.14:1 dark (body ✅)
 *   - informational on informationalSoft over backgroundGrouped → 4.87:1 light / 9.74:1 dark (body ✅)
 *   - destructive on destructiveSoft over surfaceGrouped → 5.46:1 light / 7.17:1 dark (body ✅)
 *   - destructive on destructiveSoft over backgroundGrouped → 4.93:1 light / 9.87:1 dark (body ✅)
 *
 * THE RULE (Settings inherits it): white text on brand rides `primaryStrong`
 * #C2185B (the filled-button pair `onPrimary` on `primaryStrong` = 5.87:1, AA body,
 * scheme-independent — the fill carries its own white label, so one value serves both
 * schemes); the identity pink `#E91E63` is accent/tint (light) and `#FF4081` is the
 * dark-scheme brand accent. The `primaryStrong`/`onPrimary` token pair was added for
 * the onboarding welcome CTA — the first white-text-on-brand consumer (R-2: earned,
 * not speculative). The fill-vs-background bar a filled brand button must clear is the
 * 3:1 UI-component ratio (WCAG 1.4.11), met in both schemes above.
 *
 * `logoSurface` (#ffffff, both schemes) is the chip behind third-party school
 * logos — the artwork is drawn for white paper, so the surface stays white even
 * in dark (like white podcast/album art tiles). It carries no text; the only
 * contrast obligation is chip-vs-background in dark (#fff on #000, 21.00:1).
 *
 * NON-TEXT / DECORATIVE UI tones (none carries body text; where a ratio applies
 * it is the WCAG 1.4.11 3:1 UI-component bar or an exemption, stated per token):
 * - `separator` — hairline list separators + the logo-chip stroke; matches the
 *   platform separator (UIKit .separator flattened: light #C6C6C8, dark #38383A).
 *   Decorative redundancy (rows are separated by layout), exempt from 3:1.
 *   `separatorSheet` is the same line on the card of a sheet, exempt too.
 * - `textTertiary` — the iOS disclosure-indicator tint (UIKit .tertiaryLabel:
 *   rgba(60,60,67,.3) / rgba(235,235,245,.3)). The chevron is a redundant
 *   affordance (the whole row is the accessible button), exempt from 3:1.
 * - `primarySoft` — the brand wash behind a logo-fallback monogram (`primary`
 *   at 12% alpha, precomputed — token math stays out of call sites). The
 *   monogram letter rides `primary` over it; the letter is a decorative image
 *   stand-in (the row label carries the accessible name), so no text ratio
 *   applies — for reference the pair reads at effectively primary-on-
 *   background: 4.35:1 light / 6.30:1 dark. It is also the brand Badge fill,
 *   whose text rides `onPrimarySoft` (BRAND WASH above).
 * - `ripple` — the Android pressed-state layer (on-surface at 12%, M3 States).
 *   A transient overlay, no contrast obligation.
 * - `tabBarFrost`: the fill of Android's floating tab bar, over the blurred page.
 *   `text` and `onPrimarySoft` on it are measured over the page canvases; an
 *   Android without blur (below 12) fills the bar with `surfaceSheet` instead.
 * - `tabBarRim`: the hairline around that bar. Decorative, exempt from 3:1.
 * - `scrim` — the modal / sheet backdrop (black at 40% light, 60% dark). An
 *   overlay with no foreground, no contrast obligation.
 *
 * Selected-tab states reuse `text` on `backgroundSelected` (both schemes AAA above).
 * Adding a token, changing a value, or drawing a foreground on a background not
 * listed here requires re-verifying the affected pair (the D5 trigger).
 */

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: "system-ui",
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: "ui-serif",
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: "ui-rounded",
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
})

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  twoHalf: 12,
  three: 16,
  four: 24,
  five: 32,
  fiveHalf: 48,
  six: 64,
} as const

// The native list seam and the design list rows draw from the same numbers.
export const ListGeometry = {
  rowPaddingHorizontal: 16,
  leadingGap: 16,
  headerIcon: 88,
  ios: {
    rowMinHeight: 44,
    rowPaddingVertical: Spacing.twoHalf,
    leadingIconTile: 29,
    leadingIconTileGlyph: 20,
    leadingIconTileRadius: 7,
    headerIconRadius: 20,
    trailingGap: Spacing.two,
    groupedRadius: { glass: 16, legacy: 10 },
    // A form inside a sheet follows the lists of the system: from iOS 26 on,
    // taller rows and rounder cards. A row that holds a control of the system
    // (a date, a menu) keeps the same height as a row of text.
    sheet: {
      rowMinHeight: 52,
      rowPaddingVertical: Spacing.two,
      groupedRadius: { glass: 26, legacy: 10 },
    },
  },
  android: {
    rowMinHeight: 48,
    rowPaddingVertical: Spacing.two,
    leadingIcon: 24,
    trailingGap: Spacing.three,
    groupedRadius: 16,
    outerRadius: 16,
    innerRadius: 4,
    segmentGap: 2,
    listInset: 16,
  },
} as const

// The vertical rhythm of every page React Native draws (the SwiftUI Form and
// Compose lists keep their platform spacing). It follows Gestalt proximity, as
// iOS inset-grouped lists and Material 3 lists do. Blocks stand `sectionGap`
// apart: an intro, a notice, a card or a whole section. A section title hugs its
// own card (`sectionHeaderGap`) and a footer hugs the card above it
// (`sectionFooterGap`). A title must never sit closer to the card above it than
// to the card it names.
export const PageRhythm = {
  // Top padding of a page's scroll content below a compact navigation bar.
  contentTop: Spacing.four,
  // Below an iOS large title and its header search field, which brings its own
  // bottom margin. Android never draws a large title.
  contentTopLargeTitle: Spacing.three,
  // Bottom clearance past the last block of a page's scroll content.
  contentBottom: Spacing.four,
  // Between two blocks or sections. `ListSection` ends with it, so stacked
  // sections need no gap of their own.
  sectionGap: Spacing.four,
  // A section title → its own card. Read it with Platform.select.
  sectionHeaderGap: { ios: Spacing.one + Spacing.half, default: Spacing.two },
  // A card → its own footer.
  sectionFooterGap: Spacing.one + Spacing.half,
} as const

export const Radii = {
  small: 4,
  medium: 8,
  large: 16,
  pill: 9999,
} as const

export const MaxContentWidth = 800

export const MinTouchTarget = Platform.select({ ios: 44, default: 48 })

// "TimeCalendar" is one unbreakable word: above this scale it outgrows the
// smallest readable lane and breaks mid-word.
export const WordmarkMaxFontScale = 1.5

// A row chevron is a cue, not content: at full accessibility scale it would
// rival the row's text.
export const ChevronMaxFontScale = 2

export const IconSize = {
  small: 14,
  medium: 17,
  large: 22,
  xlarge: 28,
} as const

export const ColorDotSize = {
  small: 8,
  medium: 12,
  large: 16,
} as const

export const ThumbnailSize = {
  medium: 40,
  large: 56,
} as const

export const StateOpacity = {
  pressed: 0.65,
  disabled: 0.55,
} as const

// The buttons of a number on iPhone, as iOS 26 draws a stepper.
export const StepperStyle = {
  width: 94,
  height: 32,
  // Before iOS 26 a stepper is a rounded rectangle.
  radius: { glass: 16, legacy: 8 },
  glyph: { length: 13.33, thickness: 2 },
  dividerHeight: 24,
  // Of the sign that can go no further.
  disabledOpacity: 0.3,
  fill: { light: "rgba(118,118,128,0.12)", dark: "rgba(255,255,255,0.07)" },
  // Over the fill, on the half under the finger: iOS makes it darker in dark too.
  pressed: { light: "rgba(0,0,0,0.09)", dark: "rgba(0,0,0,0.41)" },
  divider: { light: "#B9B9BC", dark: "#6F6F74" },
} as const

export const Elevation = {
  raised: {
    light: "0 2px 6px rgba(0,0,0,0.16)",
    dark: "0 2px 6px rgba(0,0,0,0.5)",
  },
  // A bar that floats over the whole page.
  floating: {
    light: "0 6px 20px rgba(0,0,0,0.12), 0 1px 3px rgba(0,0,0,0.08)",
    dark: "0 6px 20px rgba(0,0,0,0.5)",
  },
} as const

export const Motion = {
  fast: 150,
  base: 250,
  slow: 400,
} as const

export const Layout = {
  // Bottom scroll room under a floating control (a FAB, an undo banner), so
  // the last row can scroll clear of it.
  fabClearance: 96,
} as const
