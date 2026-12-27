# R02: a message starts the app without a window

Tried on 2026-12-26 for [T01](../epics/E01-next-class-on-the-wrist/T01-start-without-a-window.md), on hosted Macs, with release builds.

## What the simulator cannot show

- **The delivery of the message.** For a message without an alert, `simctl push` starts the app in the background, but gives it a *background
  fetch* (`UIFetchContentInBackgroundAction` in the system log of iOS 26), never the message: not when the app is open, in memory or stopped. In the
  tests, our own code calls the same method as iOS, with the same content.
- **What iOS allows.** For the same reason, the simulator refuses to start a stopped app that has only `remote-notification` in `UIBackgroundModes`, as ours does.
  The tests add `fetch`, in the test build only.
- **The difference between "stopped by iOS" and "closed by hand".** The simulator starts the app again after `kill -9` and after
  `simctl terminate`. A real iPhone does not start an app that was closed by hand.

## iOS may connect a window by itself

[D02](../decisions/D02-the-push-wakes-the-app.md) supposes that iOS starts the app without a window, so without JavaScript. In the simulator, for
its background fetch, a window connects 5 to 70 ms after the start, with the app still in the background. A developer reports the same on an iPhone 15 Pro with iOS 27.2: about
0.2 s after the start, and 37 ms before the message
([Apple forum](https://developer.apple.com/forums/thread/856301), read as an excerpt in a search result only).

When that happens, Expo starts JavaScript with the whole root screen, although the student did not open the app. The native
part then does nothing. It only acts when no window came. The tests hold the window back to play that case.

It does happen outside our tests. In [expo/expo#52878](https://github.com/expo/expo/issues/52878), the reporter sees a start in the background with no window and
no JavaScript (Expo 58, simulator of iOS 27). Another developer sees it on an iPhone 14 Pro Max with iOS 27.2: no JavaScript for 68 minutes, until the app was
opened. The issue is open, and Expo has not confirmed it yet. If Expo repairs it, our native part can go.

An ordinary start also reads "background" at first: the window connects in that state. So when a message arrives in the first moments after the student
opened the app, our code may take it for a start by iOS. That is safe: it starts the same JavaScript, and the window that connects just after shows its screen
in it, as in the case "opened 0 to 2 s after the message" below. In our test of that exact moment, the app had already left that state, and our code did nothing.

## What works

Simulators of iOS 26 and iOS 27, with the message given by our own code. "Update" means an update over the air downloaded before, from a local
server, with a certificate made for the test: the code of the update ran each time.

| Case | What happened |
|---|---|
| App stopped, no window | JavaScript starts once. The handler is called 0.6 to 1.8 s after the start of the process, with or without an update |
| Then opened, or opened 0 to 2 s after the message | The usual first screen, in the same JavaScript |
| Opened while expo-updates still looks for its bundle | The usual first screen, mounted once, with the code of the update. Our code gives the bundle to the window |
| The same, but our code does not give the bundle (control) | The app stays on its splash screen |
| iOS connects a window by itself while expo-updates still looks for its bundle | The usual first screen, mounted once. The native part does nothing |
| iOS connects a window by itself | The window starts JavaScript, once. The native part does nothing |
| App in memory, message 10 s after it left the screen | The handler runs in the JavaScript that is already there, while the app stays in the background. Shown on iOS 26 only: the log of iOS 27 has no handler before the app is opened again |
| Then a press on a link, as a widget does | The right screen |
| Then a press on a notification | The calendar, as without a message before. On iOS 26, when no window had come, the app was already gone at the press, so this shows a new start. On iOS 27 it is the same JavaScript |

The three cases with "still looks for its bundle" were played again on 2026-12-27, because the first test held the start back too late, when the bundle was already
known. Now the update server does not answer and expo-updates waits 15 s for it, as its own setting allows. The student opens the app during that time. Nothing is changed in expo-updates
([run](https://github.com/timecalendar/timecalendar/actions/runs/52042412616), both versions).

**JavaScript can come too late.** In 12 of 69 starts, with a window as well as without, it needed 13 to 70 s. In three more, it
never started: iOS stopped one app because its time in the background was over, and the two others were gone later, without a crash report. After 25 s, React Native Firebase gives up on
the message: the handler is never called, and the student finds the usual screen. In the two starts looked at closely, no thread waits for another. The
app has the lowest priority of the system, and each read of the disk is very slow, also those of its own code. In the one with a complete log, JavaScript starts when iOS raises the
priority, just before the end of the time it gives. In the longest series, the late starts were among the first five. The eleven that followed took less than 1 s, even with the
processor overloaded, probably because the code was in memory by then. In the run of 2026-12-27, no start was late. A real iPhone may give more to an app that has a message to handle: only the trial can tell.

On a fresh install, the welcome journey covers the screen that a notification opens, with or without a message before. The tests leave the
welcome first.

A mistake to remember: in a release build, `RCTDevMenuConfiguration.defaultConfiguration` returns nil, although React Native declares that it never does. A
plain Swift call then stops the app at the start of the host. Each new version of Expo or React Native must pass these tests again.

## What the trial must measure

On a real iPhone, with a test build. The hidden developer page lists and exports the steps.

1. Does iOS give the message to the stopped app, with `remote-notification` alone? React Native Firebase says that iOS may not, unless the app
   registers for remote messages early. Our `mobile/firebase.json` turns its automatic registration off, so it then registers only when the
   launch options contain the message. If nothing is recorded, look there first.
2. "message received, window" or "message received, no window"? With a window, the whole root screen runs in the background, and T03 must accept it or prevent it.
3. The time from "process started" to "handler called", on an old iPhone, against the 20 seconds of D02. Also the first start after the phone was
   turned on or used for something heavy, when the code of the app must be read from the disk again. "message received" with no "handler called" after it means a lost message.
4. The same with the app in memory, after a few minutes and after a night.
5. Closed by hand: nothing must be recorded.
6. A press on the widget and one on the alert, just after such a start.
7. A message after the phone was turned on and before its first unlock. The steps are in a file without protection, so that the recorder can read and add to
   them at that moment. The simulator cannot show it: if older steps are missing after a restart, do not draw a conclusion from that part. The app itself may not read its own
   data before the first unlock, which T03 must accept.
