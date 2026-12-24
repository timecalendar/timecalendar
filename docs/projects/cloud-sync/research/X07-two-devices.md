# X07. Two phones that react to each other, on the CI runner

Run on 2026-12-24 on GitHub Actions, for the first half day of [T40](../epics/E03-phones-share-an-account/T40-two-phones-proof.md).
Everything is **OBSERVED** unless a line says **INFERRED**. The last section lists what is **NOT TESTED**.

## 1. Answer

1. **One runner holds it all**: two Android emulators, the server with its database, and Keycloak. Memory is not the limit, the processors are. Start the servers first, then the emulators, then wait until they are calm.
2. **One script that alternates works.** A short flow on phone A, a wait until the server has the result, a short flow on phone B. Today's app passed 6 plays out of 6 on three runners.
3. **iOS: yes.** Keycloak 26.8.4 starts from its archive on the nightly's Mac runner, in 9 to 29 seconds, and Safari in the simulator shows its login page. The risk there is GitHub, which often gave us no Mac.

## 2. The runs

| Run | What was new | Result |
| --- | --- | --- |
| [1](https://github.com/timecalendar/timecalendar/actions/runs/51557837068) | First try | The emulators did not find their virtual devices. No Mac in three tries |
| [2](https://github.com/timecalendar/timecalendar/actions/runs/51559217170) | Everything starts at the same time | Both apps work, but "System UI isn't responding" covers them |
| [3](https://github.com/timecalendar/timecalendar/actions/runs/51561597883), 2 runners | Servers first, wait for calm, Android's error windows off | Phones calm. The new name is typed in front of the old one, and the wait on the server catches it |
| [4](https://github.com/timecalendar/timecalendar/actions/runs/51564432491), 3 runners | The cursor is put after the old name | 3 plays of 6 pass. The other 3 still type in front of the old name |
| [5](https://github.com/timecalendar/timecalendar/actions/runs/51567411736), 3 runners and 2 Macs | The flow types until the field holds the name | **All pass: 6 plays of 6**, and both Macs |

The three changes before run 3 were made together. I cannot say which one removed the windows.
Logs, videos and screenshots stay on these pages for 14 days. The temporary workflow is in the commits of the pull request that adds this note.

## 3. Question 1: does one runner hold it?

Runner: `ubuntu-latest`, 4 processors, 16 GB. Emulators: Android 14 with Google APIs (it has Chrome), 2 processors and 2 GB each. Runs 3 to 5, eight runners:

| Measure | Result |
| --- | --- |
| Memory used at the worst moment | 10.5 to 10.8 GB. At least 5.0 GB stayed available, no swap, no process killed |
| Share of the two emulators | 8.1 to 8.3 GB together |
| Keycloak alone (run 1) | 570 MB. The server 155 MB, Postgres 30 MB, Redis 7 MB |
| Keycloak ready | 19 to 32 s |
| Server ready, with its database | 42 to 62 s |
| Both emulators booted, counted from their own start | 53 to 73 s |
| App installed on both | 85 to 116 s |
| Calm (load under 4) | **185 to 314 s** |
| Load at the worst moment | 7.3 to 9.4 on 4 processors |
| Emulator crashes | None on these eight runners |

INFERRED: 10 to 12 minutes for the two-phone part of a nightly run, without the builds.

## 4. Question 2: how do two runs react to each other?

**Recommended: one script that alternates.** [`run_two_devices.sh`](../../../../mobile/e2e/run_two_devices.sh) plays a scenario, a short Bash file. The one proven here is [`shared-calendar-name.sh`](../../../../mobile/e2e/two-devices/shared-calendar-name.sh). Its heart:

```sh
on B type-name.yaml "NAME=$from_b"        # B leaves the form open
on A type-name.yaml "NAME=$from_a"
on A save-name.yaml "NAME=$from_a"
wait_until 30 "the server has the name from A" server_name_is "$from_a"
on B save-name.yaml "NAME=$from_b"        # B's open form still holds its text
wait_until 30 "the server has the name from B" server_name_is "$from_b"
on A see-name.yaml "NAME=$from_b"         # A shows what B did
```

It uses the one thing two phones can already change for each other without an account: the name of a shared calendar.

- **The wait** asks the server's own address every second, and names what it waits for when it gives up. In run 5 the server always had the name at the first question, because the app closes its form after the server's answer. **Sync will differ:** its queue sends later, so T40 waits for the record itself.
- **An app stays as the last flow left it.** So a form can be open on B while A saves. That is the case that matters for sync.
- **Nine steps take 240 to 315 s.** Maestro itself takes several seconds to start for each step. Few longer steps are better than many short ones.
- **The other way also works:** two Maestro runs at the same time, B asking the server from inside its flow (`runScript` with `http.get` in a `repeat`). It passed on the six runners of runs 4 and 5, in 54 to 84 s, with no port conflict. I do not recommend it: a failure of A shows as a long wait of B, and the order of events is no longer written in one place.

**Three traps:**

| Trap | What to do |
| --- | --- |
| A loose check passed on "Phone A 101053E2E Rename Baseline" | Compare a typed text exactly, then ask the server |
| The form takes the focus and moves up for the keyboard after it shows, so a tap can come too early | Type until the field holds the text. Run 5 never needed a second try, so the loop is a safety net |
| A second try meets a server that the first one changed | `run_two_devices.sh` never tries again. Names are new for each play |

**Sign-in in the emulator** passed on both phones on all eight runners of runs 3 to 5, in 30 to 42 s each: Chrome opened Keycloak's page, signed in with a password, and came back to the app. It needs this, once per emulator:

```sh
adb -s $d reverse tcp:$PORT tcp:$PORT   # localhost is then the runner: one issuer for all
adb -s $d shell pm grant com.android.chrome android.permission.POST_NOTIFICATIONS
adb -s $d shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"
adb -s $d shell am set-debug-app --persistent com.android.chrome
```

**Offline.** Airplane mode cuts `10.0.2.2` (the API) and leaves `adb reverse` addresses reachable. The network is back 2 to 3 s after. So a test that cuts the network must reach the API through `10.0.2.2`, as the nightly build does.

## 5. Question 3: iOS

Archive of Keycloak 26.8.4, started with `bin/kc.sh start-dev --import-realm`. Each start gave a token.

| Runner | Archive | Java 17, first start | Java 21, second start | Memory | Login page |
| --- | --- | --- | --- | --- | --- |
| `macos-26` (the nightly's, 3 processors, 7 GB) | 3 s | 29 s | 9 s | 480 MB | Shown in Safari |
| `macos-15-intel` | 6 s | 113 s | 59 s | 500 MB | Not loaded after 25 s |

Both versions of Java are already on the images. The simulator needs no `adb reverse`: it shares the Mac's `localhost`. Safari shows a first-use bubble over the page, which a flow must close.

**The Mac itself is the weak point.** GitHub dropped the job three times in run 1, each time after 15 minutes: "not acquired by Runner of type hosted", with a note about the capacity of its ARM Macs. The [nightly run of 2026-12-23](https://github.com/timecalendar/timecalendar/actions/runs/51410732234) lost its iOS job the same way.

## 6. Recommended design for T40

1. **A separate Android job for two phones.** The nightly job boots one emulator through an action that cannot boot two. [`start_two_emulators.sh`](../../../../mobile/e2e/start_two_emulators.sh) does it.
2. **Order:** server, login server, emulators, calm, scenario.
3. **Login server:** the one of `pnpm worker up` (`server/docker-compose.worker.yml`, profile `login`, and its realm file). It already uses a `localhost` issuer. On the Mac, the archive with the same realm file.
4. **Scenarios** in `mobile/e2e/two-devices/`, flows in `mobile/.maestro/two-devices/`. The nightly journeys do not pick them up, so the limit of five journeys is untouched.
5. **On iOS, the sign-in journeys only,** on one simulator. Two phones on Android only.
6. **Keep the three rehearsals local,** as the ticket says.

## 7. NOT TESTED

- An account, sync, or the app's own sign-in: they do not exist in the app yet. The browser was opened by `adb`, not by the app.
- The login server of `pnpm worker up` on a runner. I used a small realm of my own, with the same Keycloak version.
- Stability over weeks. Six good plays in one morning say little about a rare failure.
- The app and Keycloak together on the Mac, two simulators, and the scenario on iOS.
- Google and Apple sign-in, and mail.
- A browser signed in to the same account next to the two phones (R11, section 3.6).
- The builds were reused from earlier runs: the server image of the nightly of 2026-12-23, and the app of the branch of #736.
