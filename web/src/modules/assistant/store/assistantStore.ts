import "@/lib/zod-setup"
import { z } from "zod"
import { create } from "zustand"
import { type PersistStorage, persist } from "zustand/middleware"
import type { AssistantSchool } from "@/modules/assistant/types/AssistantSchool"
import type { AssistantSession } from "@/modules/assistant/types/AssistantSession"

// The assistant survives the WebView reloading a step: its session lives in
// localStorage under the key, and in the plain JSON shape, it has always used.
// A missing, blocked or corrupted entry starts an empty session.
export const ASSISTANT_STORAGE_KEY = "AssistantContextData"

type AssistantStoreState = AssistantSession & {
  /** Starts a session for a school the app knows. */
  startWithSchool: (school: AssistantSchool) => void
  /** Starts a session for a school the student typed in the app. */
  startWithoutSchool: (
    details: Pick<AssistantSession, "schoolName" | "gradeName">,
  ) => void
}

// Older sessions stored the whole school DTO: its `id` and `name` still parse.
const storedSessionSchema = z.object({
  school: z
    .object({ id: z.string(), name: z.string() })
    .nullish()
    .transform((school) => school ?? undefined),
  schoolName: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  gradeName: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
})

const hasLocalStorage = () =>
  typeof window !== "undefined" && "localStorage" in window

/** Reads and writes the session as plain JSON (no `{ state, version }` envelope). */
const sessionStorage: PersistStorage<AssistantSession> = {
  getItem: (name) => {
    if (!hasLocalStorage()) return null
    try {
      const raw = window.localStorage.getItem(name)
      if (raw === null) return null
      const parsed = storedSessionSchema.safeParse(JSON.parse(raw))
      return parsed.success ? { state: parsed.data, version: 0 } : null
    } catch {
      return null
    }
  },
  setItem: (name, { state }) => {
    if (!hasLocalStorage()) return
    try {
      window.localStorage.setItem(name, JSON.stringify(state))
    } catch {
      // Storage disabled or full: the assistant still works for this page view.
    }
  },
  removeItem: (name) => {
    if (!hasLocalStorage()) return
    try {
      window.localStorage.removeItem(name)
    } catch {
      // Nothing to clean up when storage is disabled.
    }
  },
}

export const useAssistantStore = create<AssistantStoreState>()(
  persist(
    (set) => ({
      school: undefined,
      schoolName: undefined,
      gradeName: undefined,
      startWithSchool: ({ id, name }) =>
        set({
          school: { id, name },
          schoolName: undefined,
          gradeName: undefined,
        }),
      startWithoutSchool: ({ schoolName, gradeName }) =>
        set({ school: undefined, schoolName, gradeName }),
    }),
    {
      name: ASSISTANT_STORAGE_KEY,
      storage: sessionStorage,
      partialize: ({ school, schoolName, gradeName }) => ({
        school,
        schoolName,
        gradeName,
      }),
    },
  ),
)
