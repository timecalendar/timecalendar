import {
  cleanTaskText,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import { useMemo, useRef, useState } from "react"
import {
  type SavedEdit,
  tieActions,
  type WorkspaceActions,
} from "../store/calendarStore"
import type { WorkspaceEvent } from "../types"
import type { Task } from "./tasks"

/** Where a text is typed: the page of the tasks, or the details of an event. */
export type TaskPlace = WorkspaceEvent | "page"
const placeKeyOf = (place: TaskPlace) => (place === "page" ? place : place.key)

/** `actions` are those of the workspace that it was typed for. */
type Typed = { text: string; actions: WorkspaceActions }

type Draft = Typed & {
  task: Task
  place: string
  saving?: Promise<boolean>
}

/** What a list that closes has saved, and what it could not. */
export type LeftTexts = {
  added: SavedEdit<boolean> | null
  hasTooLong: boolean
}

/**
 * The texts being typed. They are kept here, and not in the lists: a refresh or
 * another tab can move a task to another list, or remove it, while its text is
 * being typed. A text only goes away once it is saved, or when the student
 * gives it up.
 */
export function useTaskEditing() {
  const drafts = useRef(new Map<string, Draft>())
  /** By the key of their event. */
  const newTexts = useRef(new Map<string, Typed>())
  /** The tasks being edited, as they were when the edit began. */
  const [edited, setEdited] = useState<readonly Task[]>([])

  const actions = useMemo(() => {
    const publish = () =>
      setEdited([...drafts.current.values()].map(({ task }) => task))

    const cancel = (id: string) => {
      if (drafts.current.delete(id)) publish()
    }

    /** False when it is not saved: the text stays in its field. */
    const save = async (id: string): Promise<boolean> => {
      const draft = drafts.current.get(id)
      if (!draft) return true
      const { task, text } = draft
      if (cleanTaskText(text) === task.text) {
        cancel(id)
        return true
      }
      if (validateTaskText(text)) return false
      draft.saving ??= draft.actions.saveTaskText(task, text).then((saved) => {
        delete draft.saving
        if (saved === null) return false
        // Not when the student went on typing meanwhile.
        if (draft.text === text) cancel(id)
        return true
      })
      return draft.saving
    }

    /** Null when it is not saved: the text goes back to its field. */
    const add = async (event: WorkspaceEvent) => {
      const typed = newTexts.current.get(event.key)
      if (!typed || validateTaskText(typed.text)) return null
      const { text, actions: own } = typed
      newTexts.current.delete(event.key)
      const saved = await own.addTask(event, text)
      if (saved?.value) return saved
      const since = newTexts.current.get(event.key)?.text
      newTexts.current.set(event.key, {
        text: since ? `${text}\n${since}` : text,
        actions: own,
      })
      return null
    }

    return {
      start: (task: Task, place: TaskPlace) => {
        if (drafts.current.has(task.id)) return
        drafts.current.set(task.id, {
          task,
          place: placeKeyOf(place),
          text: task.text,
          actions: tieActions(),
        })
        publish()
      },
      type: (id: string, text: string) => {
        const draft = drafts.current.get(id)
        if (draft) draft.text = text
      },
      textOf: (id: string) => drafts.current.get(id)?.text ?? "",
      cancel,
      save,
      typeNew: (event: WorkspaceEvent, text: string) => {
        const typed = newTexts.current.get(event.key)
        if (text === "") newTexts.current.delete(event.key)
        else if (typed) typed.text = text
        else newTexts.current.set(event.key, { text, actions: tieActions() })
      },
      newTextOf: (event: WorkspaceEvent) =>
        newTexts.current.get(event.key)?.text ?? "",
      add,
      /** Saves what was being typed in a list that closes. */
      leave: async (place: TaskPlace): Promise<LeftTexts> => {
        const left: LeftTexts = { added: null, hasTooLong: false }
        // Only those of now: another one can begin while these are saved.
        const own = [...drafts.current].filter(
          ([, draft]) => draft.place === placeKeyOf(place),
        )
        for (const [id, draft] of own) {
          const error = validateTaskText(draft.text)
          if (error === "textRequired") cancel(id)
          else if (error) left.hasTooLong = true
          else await save(id)
        }
        if (place === "page") return left
        const error = validateTaskText(
          newTexts.current.get(place.key)?.text ?? "",
        )
        if (error === "textTooLong") left.hasTooLong = true
        else if (!error) left.added = await add(place)
        return left
      },
    }
  }, [])

  return useMemo(() => ({ ...actions, edited }), [actions, edited])
}

export type TaskEditing = ReturnType<typeof useTaskEditing>
