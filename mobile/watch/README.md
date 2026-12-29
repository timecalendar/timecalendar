# The Apple Watch app

The watch app and its widget, two targets that `app.plugin.js` adds to the generated iPhone
project. The iPhone app contains the watch app, and the watch app contains the widget. There
is no React Native in them, and no pod.

What we build and why: `docs/projects/apple-watch/`.

| Folder    | Target                                                                             |
| --------- | ---------------------------------------------------------------------------------- |
| `app/`    | `TimeCalendarWatch`, `<iPhone app>.watchkitapp`                                    |
| `widget/` | `TimeCalendarWatchWidget`, `<iPhone app>.watchkitapp.widget`                       |
| `core/`   | The Swift package `WatchCore`, linked to both: [the rules of time](core/README.md) |

## The switch

- `channels.json` says for each channel if the watch app is in its builds. When you turn a
  channel on, add the two targets to its `extensions` in `mobile-release.config.json`, or the
  release tool does not sign them. `app.plugin.test.ts` fails while the two files disagree.
- `WATCH_APP=1` puts the watch app in a build that has no channel: a development build or one of
  the CI. A build of a store channel refuses it.
- After you turn it off for a local build, start from a new `ios/` folder: `expo prebuild` does it,
  but `expo prebuild --no-clean` keeps the two targets. With the switch on, `--no-clean` brings them
  up to date.
- To run the iPhone journeys with the watch app in the build, start `ci-mobile-e2e.yml` by hand
  with `watch_app` on.

The plugin also writes `HasWatchApp` in the `Info.plist` of the iPhone app. Without it, the iPhone
never opens a session with a watch.

A test of the watch app needs a simulator with the service `com.apple.wcd`. Simlock turns it off:
lease with `--except connectivity`. Without the service no session activates, and the iPhone app
crashes in about one start of 150, in Apple's framework.

While it is off, `app.config.ts` does not list the plugin, so nothing here is in the native
version. When it is on, a change of `app/`, `widget/`, `core/Package.swift` or `core/Sources/`
gives a new native version, for Android too: Expo hashes the whole config for both.

## Add code

- **A file:** put it in `app/` or `widget/`, or in a folder inside. The plugin finds it. For a new
  kind of file, such as a text catalogue, add its extension to `FILE_TYPES` in `app.plugin.js`.
- **What both targets need:** put it in `core/Sources/WatchCore/`, `public`, and
  `import WatchCore` in their files.
- **The icon** is the one of the iPhone app, copied at prebuild. **The texts of `Info.plist`, the
  App Group and the versions** are written by `app.plugin.js`.

## Check a build

`ci-mobile-watch.yml` makes an archive on the runner of the releases, reads it, and starts the
watch app on the smallest and the largest watch, with watchOS 10.0 and with the newest one.

Its artifact `watch-screens` holds the [pictures of the screens](pictures/README.md). Look at them
before you ask for a review of a change of `app/` or `widget/`.

The script that reads the archive also reads the signed `.ipa` of a release run, on any system:

```sh
node mobile/scripts/read-ios-package.js TimeCalendar.ipa --signed          # iPhone app and widget
node mobile/scripts/read-ios-package.js TimeCalendar.ipa --signed --watch  # and the watch app
```

It ends with 0 for a complete app, 1 for one that is not, and 2 when it cannot read the file.

## Read the first signed file of a channel

A release run keeps its `.ipa` only with `submit` off, and it refuses a commit that is not on
`main`. So the pull request that turns a channel on cannot be tried on its branch. Once it is
merged:

1. Start `mobile-release.yaml` by hand on `main` for this channel, for `ios`, with `submit` off.
2. Download its `.ipa`, and read it with `--signed --watch`.
3. If it is complete, start the workflow again with `submit` on and the number of that run in
   `artifact_run_id`: it sends the same file. If not, revert the pull request.

In preview, a merge also starts a build that goes to TestFlight without this check, while the
repository variable `MOBILE_OTA_AUTO_PREVIEW` is `true`. Turn it off before you merge the pull
request that turns preview on, and turn it on again after step 3.
