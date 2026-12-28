// What the phone keeps outside SQLite and MMKV, in memory, so that a test sees what
// is left after the data was removed. A test file gives them in place of the native
// modules:
//
//     jest.mock("expo-secure-store", () =>
//       jest.requireActual("@/test-support/phone-stores").secureStore)

export const secrets = new Map<string, string>()

export const secureStore = {
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  getItemAsync: (key: string) => Promise.resolve(secrets.get(key) ?? null),
  setItemAsync: (key: string, value: string) => {
    secrets.set(key, value)
    return Promise.resolve()
  },
  deleteItemAsync: (key: string) => {
    secrets.delete(key)
    return Promise.resolve()
  },
}

export const scheduled = new Set<string>()
export const tray = new Set<string>()

export const notifications = {
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  addNotificationResponseReceivedListener: () => ({ remove() {} }),
  setNotificationHandler: () => undefined,
  setNotificationChannelAsync: () => Promise.resolve(null),
  getLastNotificationResponseAsync: () => Promise.resolve(null),
  getAllScheduledNotificationsAsync: () =>
    Promise.resolve([...scheduled].map((identifier) => ({ identifier }))),
  scheduleNotificationAsync: ({ identifier }: { identifier: string }) => {
    scheduled.add(identifier)
    return Promise.resolve(identifier)
  },
  cancelScheduledNotificationAsync: (identifier: string) => {
    scheduled.delete(identifier)
    return Promise.resolve()
  },
  dismissAllNotificationsAsync: () => {
    tray.clear()
    return Promise.resolve()
  },
}

/** The one of modules/schedule-widget. */
export const widget: { snapshot: string | null } = { snapshot: null }

export const scheduleWidget = {
  setSnapshot: (json: string) => {
    widget.snapshot = json
    return Promise.resolve()
  },
  clearSnapshot: () => {
    widget.snapshot = null
    return Promise.resolve()
  },
  reloadWidgets: () => Promise.resolve(),
}

/** What the native part of modules/watch-link keeps, and gives to a watch. */
export const watch: { document: string | null } = { document: null }

export const watchLink = {
  getWatchState: () =>
    Promise.resolve({
      isSettled: true,
      isPaired: true,
      isAppInstalled: true,
      isWidgetOnFace: true,
      isReachable: true,
      keptRevision: null,
      faceUpdatesLeft: 50,
    }),
  sendToWatch: (json: string) => {
    watch.document = json
    return Promise.resolve({
      status: "sent",
      bytes: json.length,
      sentBy: ["context"],
      failures: [],
    })
  },
  addWatchStateListener: () => ({ remove() {} }),
  addWatchSendFailureListener: () => ({ remove() {} }),
}

/** Pictures kept by expo-image. */
export const pictures = new Set<string>()

const clearPictures = () => {
  pictures.clear()
  return Promise.resolve(true)
}

export const image = {
  Image: { clearDiskCache: clearPictures, clearMemoryCache: clearPictures },
}

/** The files of the phone, by address, and those of them that hold nothing. */
export const files = new Set<string>()
export const emptied = new Set<string>()

export const fileSystem = {
  FileMode: { ReadOnly: "r" },
  File: class {
    private readonly uri: string
    constructor(...parts: string[]) {
      this.uri = parts.join("/")
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf("/") + 1)
    }
    get parentDirectory() {
      return this.uri.slice(0, this.uri.lastIndexOf("/"))
    }
    get exists() {
      return files.has(this.uri)
    }
    delete() {
      if (!files.delete(this.uri)) throw new Error("No such file")
      emptied.delete(this.uri)
    }
    writeSync(content: string) {
      if (content !== "") throw new Error("Nobody writes a file")
      files.add(this.uri)
      emptied.add(this.uri)
    }
  },
}
