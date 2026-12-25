import {
  cleanTaskText,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import { format } from "date-fns"
import { useMemo, useRef, useState } from "react"
import { type SavedEdit, workspaceActions } from "../store/calendarStore"
import { newId } from "../store/workspaceEdits"
import type { WorkspaceEvent } from "../types"
import { eventInterval } from "./dateHelpers"
import { keyOfDate } from "./personalEvents"
import type { Task } from "./tasks"

/** Where a text is typed: the page of the tasks, or the details of an event. */
export type TaskPlace = WorkspaceEvent | "page"
const placeKeyOf = (place: TaskPlace) => (place === "page" ? place : place.key)

/** Where a new text is kept: with its class, or with the day of its event. */
const newTextKeyOf = (event: WorkspaceEvent) => {
  const { key, personalId: id } = event
  if (id === undefined) return key
  const day = format(eventInterval(event).start, "yyyy-MM-dd")
  return keyOfDate({ id, day })
}

type NewText = {
  text: string
  event: string | undefined
  /** Typed while the event did not repeat: when it moves, the text goes with it. */
  follows: boolean
}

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

/**
 * The text for this event, and where it is kept. A series has one for each date. An
 * event that shows once has only one field: it also shows the text of a date that is
 * gone, which is then not `isSure`. Only the student can save it on another day.
 */
function findNewText(
  newTexts: ReadonlyMap<string, NewText>,
  event: WorkspaceEvent,
) {
  const key = newTextKeyOf(event)
  const here = newTexts.get(key)
  if (here) {
    // From now on it is the text of this date.
    if (event.day !== undefined) here.follows = false
    return { key, kept: here, isSure: true }
  }
  if (event.personalId === undefined || event.day !== undefined) return null
  const [other] = [...newTexts]
    .filter(([, kept]) => kept.event === event.personalId)
    .sort(([, a], [, b]) => Number(b.follows) - Number(a.follows))
  return other
    ? { key: other[0], kept: other[1], isSure: other[1].follows }
    : null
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

    const findNew = (event: WorkspaceEvent) =>
      findNewText(newTexts.current, event)

    /** What is saved without a word of the student. */
    const sureTextOf = (event: WorkspaceEvent) => {
      const found = findNew(event)
      return found?.isSure ? found.kept.text : ""
    }

    /** Null when it is not saved: the text goes back to its field. */
    const add = async (event: WorkspaceEvent) => {
      const found = findNew(event)
      if (!found || validateTaskText(found.kept.text)) return null
      const { key, kept } = found
      newTexts.current.delete(key)
      const saved = await workspaceActions.addTask(event, kept.text)
      if (saved?.value) return saved
      const since = newTexts.current.get(key)
      const text = since ? `${kept.text}\n${since.text}` : kept.text
      newTexts.current.set(key, { ...kept, text, follows: false })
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
        const old = findNew(event)
        if (old) newTexts.current.delete(old.key)
        const { personalId, day } = event
        if (text !== "")
          newTexts.current.set(newTextKeyOf(event), {
            text,
            event: personalId,
            follows: day === undefined,
          })
      },
      /** The open event has another id or day: what is typed for it goes with it. */
      follow: (from: WorkspaceEvent, to: WorkspaceEvent) => {
        for (const draft of drafts.current.values())
          if (draft.place === from.key) draft.place = to.key
        const [old, key] = [newTextKeyOf(from), newTextKeyOf(to)]
        const kept = newTexts.current.get(old)
        if (!kept || old === key || newTexts.current.has(key)) return
        newTexts.current.delete(old)
        newTexts.current.set(key, { ...kept, event: to.personalId })
      },
      newTextOf: (event: WorkspaceEvent) => findNew(event)?.kept.text ?? "",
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
        const typed = sureTextOf(event)
        const all = [...own.map(([, { text }]) => text), typed]
        if (all.some((text) => validateTaskText(text) === "textTooLong"))
          return "tooLong"
        for (const [id, { text }] of own) {
          if (validateTaskText(text)) cancel(id)
          else if (!(await save(id))) return "notSaved"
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
        const error = validateTaskText(sureTextOf(place))
        if (error === "textTooLong") left.hasTooLong = true
        else if (!error) left.added = await add(place)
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
