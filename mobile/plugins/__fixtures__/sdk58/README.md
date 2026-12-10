Pristine Expo SDK 58 prebuild output (`APP_VARIANT=development`, the four
runtime-polish plugins removed from `app.config.ts`), captured so the plugin
unit tests run against the real template anchors. Regenerate after an Expo SDK
bump: copy `mobile/` to a temp dir, drop those four plugin entries, run
`npx expo prebuild --no-install --platform all`, and copy `MainActivity.kt` and
`ios/Podfile` here.
