import type { SeenDate } from "@timecalendar/client-core/events"
import {
  cleanTaskText,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import { useMemo, useRef, useState } from "react"
import {
  type SavedEdit,
  useWorkspaceStore,
  workspaceActions,
} from "../store/calendarStore"
import { dateOfTasks } from "../store/seriesEdits"
import { newId } from "../store/workspaceEdits"
import type { WorkspaceEvent } from "../types"
import { keyOfDate } from "./personalEvents"
import type { Task } from "./tasks"

/** Where a text is typed: the page of the tasks, or the details of an event. */
export type TaskPlace = WorkspaceEvent | "page"
const placeKeyOf = (place: TaskPlace) => (place === "page" ? place : place.key)

/**
 * Where a new text is kept. A date of a series is known by its name: an undo gives it
 * another id, and a move another day. Any other event is known by its id.
 */
const newTextKeyOf = ({ key, personalId, dateOf }: WorkspaceEvent) =>
  personalId === undefined
    ? key
    : keyOfDate(
        dateOf ? { id: dateOf.event, day: dateOf.day } : { id: personalId },
      )

/** `on` is the event that it was typed on, as long as its details stay open. */
type NewText = { text: string; on: string | undefined }

type Draft = {
  text: string
  task: Task
  /** The date where it shows, for a task of an event of the student. */
  on: SeenDate | null
  place: string
  saving?: { text: string; done: Promise<boolean> }
  /** Its id once saved, when another tab removed the task meanwhile. */
  newId: string
}

const dateOf = ({ owner }: Task) =>
  "personalEvent" in owner
    ? dateOfTasks(useWorkspaceStore.getState(), owner.personalEvent)
    : null

/** The tasks of an event can also be edited in the page. */
const isOfEvent = ({ place, task: { owner } }: Draft, event: WorkspaceEvent) =>
  place === event.key ||
  ("personalEvent" in owner && owner.personalEvent === event.personalId)

const isSaved = ({ task, newId: again }: Draft) =>
  useWorkspaceStore
    .getState()
    .tasks.some(({ id }) => id === task.id || id === again)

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
  const newTexts = useRef(new Map<string, NewText>())
  /** The tasks being edited, as they were when the edit began. */
  const [edited, setEdited] = useState<readonly Task[]>([])
  /** How many new texts were saved while their field still shows them. */
  const [savedAlone, setSavedAlone] = useState(0)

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
          draft.on,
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

    const newTextOf = (event: WorkspaceEvent) =>
      newTexts.current.get(newTextKeyOf(event))?.text ?? ""

    /**
     * Null when it is not saved: the text goes back to its field. What the student
     * submits goes to the event on screen, and what is left there only to the one it was
     * typed on.
     */
    const add = async (event: WorkspaceEvent, isLeft = false) => {
      const key = newTextKeyOf(event)
      const kept = newTexts.current.get(key)
      if (!kept || validateTaskText(kept.text)) return null
      newTexts.current.delete(key)
      const saved = await workspaceActions.addTask(
        event,
        kept.text,
        isLeft ? kept.on : undefined,
      )
      if (saved?.value) return saved
      const since = newTexts.current.get(key)
      const text = since ? `${kept.text}\n${since.text}` : kept.text
      newTexts.current.set(key, { ...kept, text })
      return null
    }

    return {
      start: (task: Task, place: TaskPlace) => {
        if (drafts.current.has(task.id)) return
        drafts.current.set(task.id, {
          task,
          on: dateOf(task),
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
        else newTexts.current.set(key, { text, on: event.personalId })
      },
      /** The open event has another id or another name: what is typed goes with it. */
      follow: (from: WorkspaceEvent, to: WorkspaceEvent) => {
        for (const draft of drafts.current.values())
          if (draft.place === from.key) {
            draft.place = to.key
            draft.on = dateOf(draft.task) ?? draft.on
          }
        const [old, key] = [newTextKeyOf(from), newTextKeyOf(to)]
        const kept = newTexts.current.get(old)
        if (!kept || (old !== key && newTexts.current.has(key))) return
        newTexts.current.delete(old)
        // What was typed on another event, and is only shown here, stays its own.
        const isTypedHere = kept.on === from.personalId
        const on = isTypedHere ? to.personalId : kept.on
        newTexts.current.set(key, { ...kept, on })
      },
      newTextOf,
      add: (event: WorkspaceEvent) => add(event),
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
        const typed = newTextOf(event)
        // The edit of a task that is gone is no part of this event: it waits.
        const there = own.filter(([, draft]) => isSaved(draft))
        const all = [...there.map(([, { text }]) => text), typed]
        if (all.some((text) => validateTaskText(text) === "textTooLong"))
          return "tooLong"
        for (const [id, draft] of own) {
          const error = validateTaskText(draft.text)
          if (error === "textRequired") cancel(id)
          else if (!error && !(await save(id)) && isSaved(draft))
            return "notSaved"
        }
        if (validateTaskText(typed)) return null
        if (!(await add(event))) return "notSaved"
        setSavedAlone((count) => count + 1)
        return null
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
        const error = validateTaskText(newTextOf(place))
        if (error === "textTooLong") left.hasTooLong = true
        else if (!error) left.added = await add(place, true)
        return left
      },
    }
  }, [])

  return useMemo(
    () => ({ ...actions, edited, savedAlone }),
    [actions, edited, savedAlone],
  )
}

export type TaskEditing = ReturnType<typeof useTaskEditing>
