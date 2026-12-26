# watch-link

Gives one text to the watch app, through Apple's WatchConnectivity. It knows nothing of
timetables. It is in every iPhone build. Without a watch, or without our app on it, every
call answers at once, does nothing and is not an error. Android and Jest have no native
part, and get the same answers from `index.ts`.

## How it fits together

- `ios/WatchLinkCore.swift` has the rules: when a document can leave, by which way, and what
  changes when the watch does. It needs only Foundation, so it is tested with a false session.
- `ios/PhoneWatchLink.swift` is the thin part around `WCSession`. Apple calls its delegate on a
  thread of its own, so every call goes through one queue.
- `ios/WatchLinkAppDelegateSubscriber.swift` starts the session when the app launches, also
  when a message starts it without a window. The launch does not wait for it.

## Sending

`sendToWatch(document, { wakesFace })` always gives the whole document, by:

1. the application context, always. The system keeps only the last one.
2. a message, when the watch app is open and reachable.
3. a fast update of the face, when `wakesFace` is true, our widget is on the face and some of
   the 50 updates of the day are left.

A document given before the session is ready waits, and only the newest one leaves. Above
60 KB once compressed, nothing leaves and the answer is `tooLarge`, with the size.

`getWatchState()` and `addWatchStateListener` say what watch there is. `isSettled` is false
while iOS has not answered yet: "no watch" is known only once it is true. When `isAppInstalled`
becomes true, this watch may have nothing yet, or be another one: send the document again.

A failure is in the answer. One that comes later, or for a document that waited, comes to
`addWatchSendFailureListener`. A code is a domain and a number, never the text of the error.

## The format, for the watch app

The three ways carry the same dictionary (`ios/WatchEnvelope.swift`):

| Key      | Type         | Value                                                               |
| -------- | ------------ | ------------------------------------------------------------------- |
| `format` | Int          | `1`. Leave anything else alone                                      |
| `data`   | Data         | the UTF-8 text, in raw DEFLATE (RFC 1951): no zlib or gzip header   |
| `sentAt` | Int (64 bit) | the clock of the sender, in milliseconds. Not an order of documents |

On watchOS, `(data as NSData).decompressed(using: .zlib)` reads it: `.zlib` is raw DEFLATE there.
`sentAt` changes at each sending, because the system does not deliver a context equal to the
last one.

They arrive in `session(_:didReceiveApplicationContext:)`, `session(_:didReceiveMessage:)`
(without a reply handler) and `session(_:didReceiveUserInfo:)`. The last context is also in
`receivedApplicationContext`. The same document can arrive three times.

**The steps of the watch,** in test builds only, come back in the same dictionary, by
`updateApplicationContext` on the watch. The system keeps only the last one, so it holds every
line that is still wanted. `getWatchSteps()` and `addWatchStepsListener` give the text.
In a production build they give nothing.

## Tests

- `tests/main.swift`: the rules and the format. `.github/workflows/ci-watch-link.yml` runs it on
  a Mac, because Foundation on Linux cannot compress, and checks the file around `WCSession`.
- `index.test.ts`: the empty version, and the steps kept for test builds.

The simulator does not support the fast update of the face. Only a real watch shows it.
