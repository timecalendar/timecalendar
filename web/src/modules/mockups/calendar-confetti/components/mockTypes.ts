export type MockPlatform = "ios" | "android"
export type MockTheme = "light" | "dark"

/** What every mock phone screen renders against. */
export type ScreenUIProps = { platform: MockPlatform; theme: MockTheme }
