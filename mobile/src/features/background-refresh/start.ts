// Side-effect import of the entry file (index.ts of the app).
import { listenToBackgroundMessages } from "./data/messages"
import { holdScreensAfterMessage } from "./ui/screens-gate"

listenToBackgroundMessages()
holdScreensAfterMessage()
