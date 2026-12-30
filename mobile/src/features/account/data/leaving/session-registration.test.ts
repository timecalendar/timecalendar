/** @jest-environment ./jest/node-environment.js */

import fs from "node:fs"
import path from "node:path"

const mockSetItemAsync = jest.fn(() => Promise.resolve())

jest.mock("expo-secure-store", () => ({
  getItem: jest.fn(() => null),
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: mockSetItemAsync,
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}))

const ROOT_LAYOUT_PATH = path.join(__dirname, "../../../../app/_layout.tsx")

describe("eager phone session registration under Metro inlineRequires", () => {
  it("keeps a top-level side-effect import of @/features/account/data/session before DataRemovalGate in _layout.tsx", () => {
    const source = fs.readFileSync(ROOT_LAYOUT_PATH, "utf8")
    const sessionImport =
      /^\s*import\s+["']@\/features\/account\/data\/session["']/m.exec(source)
    const gateUsage = /<DataRemovalGate\b/.exec(source)

    expect(sessionImport).not.toBeNull()
    expect(gateUsage).not.toBeNull()
    expect(sessionImport!.index).toBeLessThan(gateUsage!.index)
  })

  it("registers the phone session when @/features/account/data/session loads without AccountConnection", () => {
    jest.isolateModules(() => {
      const phoneSession =
        jest.requireActual<typeof import("./phone-session")>("./phone-session")
      expect(phoneSession.hasPhoneSession()).toBe(false)

      jest.requireActual("@/features/account/data/session")

      expect(phoneSession.hasPhoneSession()).toBe(true)
      expect(mockSetItemAsync).not.toHaveBeenCalled()
    })
  })
})
