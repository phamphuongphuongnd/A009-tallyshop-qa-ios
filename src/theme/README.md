# src/theme — Tallyshop theme (owner 1D)

Tokens are read from `design/tallyshop/design-system/tokens.json` at build time (`tokens.ts`), never typed by hand.
Mockup wins on look; when tokens.json changes, the app follows on the next build.

- `useTheme()` → `{ scheme, dark, colors, type, space, radius, size, shadows }`
  - `colors` (camelCase of the JSON): `primary, onPrimary, primarySoft, bg, surface, surface2, ink, inkMuted, border,
    borderStrong, profit, profitSoft, loss, lossSoft, onLoss, warn, warnInk, warnSoft, focus, cream, shopMoss…shopSlate`.
    Amber TEXT is `warnInk`; `warn` is for marks only. `stage` is design-review only.
  - `type`: `hero, display, title, headline, body, label, caption, micro` (Inter; `hero` tabular).
    `font(weight, size, lineHeight, letterSpacingEm)` for one-off ui-kit.css styles.
  - `space[1|2|3|4|5|6|8]`, `radius.sm|img|btn|card|sheet|pill`, `size.touchMin|buttonPrimaryH|buttonSecondaryH|tabbarH|fab|contentMax`,
    `shadows.card|float` (CSS strings for `boxShadow`; card is undefined in dark).
- `AA_ADJUST` (tokens.ts) — documented WCAG AA corrections over tokens.json: light `profit` #1e7f4f → #1d7b4d (Profitable
  chip 4.32 → 4.54:1). tokens.json is not edited.
- `FIXED` — colours the mockup keeps the same in both themes: scrim, snackbar (bg / ink / UNDO), initial on a shop tile.
- `SHOP_COLORS` — the six shop identity colour keys (dot + initial tile only, never data).
- `ThemeProvider preference="system|light|dark"` — force a subtree (gallery). `withAlpha(hex, a)`, `contrastRatio(a, b)`.
- **Stored preference** (`@/theme/preference`, not in the index — it loads a native store):
  `AppThemeProvider` (root layout), `useThemePreference()`, `setThemePreference('system'|'light'|'dark')`
  (expo-sqlite kv-store key `tallyshop.theme`; 2E wires Settings › Appearance), `SystemBars` (status bar, Android
  navigation-bar buttons via `modules/system-bars` incl. `<Modal>` windows, window colour).
- Tests: `__tests__/tokens.test.ts` — JSON coverage + WCAG AA for the text / edge pairs the README promises.
