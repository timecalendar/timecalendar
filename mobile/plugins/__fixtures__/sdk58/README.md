Pristine Expo SDK 58 prebuild output (`APP_VARIANT=development`, the four
runtime-polish plugins removed from `app.config.ts`), captured so the plugin
unit tests run against the real template anchors. Regenerate after an Expo SDK
bump: copy `mobile/` to a temp dir, drop those four plugin entries, run
`npx expo prebuild --no-install --platform all`, and copy `MainActivity.kt` and
`ios/Podfile` here.

`project.pbxproj` is the untouched Xcode project from the SDK 58 template
(`node_modules/expo/template.tgz` → `package/ios/HelloWorld.xcodeproj/`), used by
`modules/schedule-widget/app.plugin.test.ts` to add the widget extension target.
Regenerate it with
`tar xzf node_modules/expo/template.tgz -O package/ios/HelloWorld.xcodeproj/project.pbxproj`.
