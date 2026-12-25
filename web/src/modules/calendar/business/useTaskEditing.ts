import {
  cleanTaskText,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import { useMemo, useRef, useState } from "react"
import { type SavedEdit, workspaceActions } from "../store/calendarStore"
import { newId } from "../store/workspaceEdits"
import type { WorkspaceEvent } from "../types"
import { keyOfDate } from "./personalEvents"
import type { Task } from "./tasks"

/** Where a text is typed: the page of the tasks, or the details of an event. */
export type TaskPlace = WorkspaceEvent | "page"
const placeKeyOf = (place: TaskPlace) => (place === "page" ? place : place.key)

/**
 * Where a new text is kept: with its event, whatever the date. One that becomes a series
 * while the student types has another key then, and the text must not be lost.
 */
const newTextKeyOf = ({ personalId, key }: WorkspaceEvent) =>
  personalId === undefined ? key : keyOfDate({ id: personalId })

type Draft = {
  text: string
  task: Task
  place: string
  saving?: { text: string; done: Promise<boolean> }
  /** Its id once saved, when another tab removed the task meanwhile. */
  newId: string
}

/** The tasks of an event can also be edited in the page. */
const isOfEvent = ({ place, task: { owner } }: Draft, event: WorkspaceEvent) =>
  place === event.key ||
  ("personalEvent" in owner && owner.personalEvent === event.personalId)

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
  /** By `newTextKeyOf` their event. */
  const newTexts = useRef(new Map<string, string>())
  /** The tasks being edited, as they were when the edit began. */
  const [edited, setEdited] = useState<readonly Task[]>([])

  const actions = useMemo(() => {
    const publish = () =>
      setEdited([...drafts.current.values()].map(({ task }) => task))

    const cancel = (id: string) => {
      if (drafts.current.delete(id)) publish()
    }

    /**
     * Saves the last text of a task, after the one that is being saved. False
     * when it is not saved: the text stays in its field.
     */
    const save = async (id: string): Promise<boolean> => {
      const draft = drafts.current.get(id)
      if (!draft) return true
      const { task, text, saving } = draft
      if (saving) {
        const saved = await saving.done
        return saving.text === text ? saved : save(id)
      }
      if (cleanTaskText(text) === task.text) {
        cancel(id)
        return true
      }
      if (validateTaskText(text)) return false
      const write = async () => {
        const saved = await workspaceActions.saveTaskText(
          task,
          text,
          draft.newId,
        )
        delete draft.saving
        if (!saved?.value) return false
        draft.task = { ...task, text: cleanTaskText(text) }
        // Not when the student went on typing, or gave it up, meanwhile.
        if (draft.text === text && drafts.current.get(id) === draft) cancel(id)
        return true
      }
      draft.saving = { text, done: write() }
      return draft.saving.done
    }

    /** Null when it is not saved: the text goes back to its field. */
    const add = async (event: WorkspaceEvent) => {
      const key = newTextKeyOf(event)
      const text = newTexts.current.get(key)
      if (!text || validateTaskText(text)) return null
      newTexts.current.delete(key)
      const saved = await workspaceActions.addTask(event, text)
      if (saved?.value) return saved
      const since = newTexts.current.get(key)
      newTexts.current.set(key, since ? `${text}\n${since}` : text)
      return null
    }

    return {
      start: (task: Task, place: TaskPlace) => {
        if (drafts.current.has(task.id)) return
        drafts.current.set(task.id, {
          task,
          place: placeKeyOf(place),
          text: task.text,
          newId: newId(),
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
        const key = newTextKeyOf(event)
        if (text === "") newTexts.current.delete(key)
        else newTexts.current.set(key, text)
      },
      newTextOf: (event: WorkspaceEvent) =>
        newTexts.current.get(newTextKeyOf(event)) ?? "",
      add,
      /**
       * Saves what is being typed for an event before it is removed, so that its
       * tasks go, and come back, with their last text. Says what could not be
       * saved: the event must stay then.
       */
      saveAll: async (
        event: WorkspaceEvent,
      ): Promise<"notSaved" | "tooLong" | null> => {
        const own = [...drafts.current].filter(([, draft]) =>
          isOfEvent(draft, event),
        )
        const typed = newTexts.current.get(newTextKeyOf(event)) ?? ""
        const all = [...own.map(([, { text }]) => text), typed]
        if (all.some((text) => validateTaskText(text) === "textTooLong"))
          return "tooLong"
        for (const [id, { text }] of own) {
          if (validateTaskText(text)) cancel(id)
          else if (!(await save(id))) return "notSaved"
        }
        const isAdded = validateTaskText(typed) || (await add(event))
        return isAdded ? null : "notSaved"
      },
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
          newTexts.current.get(newTextKeyOf(place)) ?? "",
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
