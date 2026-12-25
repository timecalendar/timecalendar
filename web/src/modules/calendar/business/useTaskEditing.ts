import {
  eventsOfDate,
  firstNameOf,
  intlClock,
} from "@timecalendar/client-core/events"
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
import { newId } from "../store/workspaceEdits"
import type { WorkspaceEvent } from "../types"
import { keyOfDate } from "./personalEvents"
import { toDatedEvent } from "./repeats"
import type { Task } from "./tasks"

/** Where a text is typed: the page of the tasks, or the details of an event. */
export type TaskPlace = WorkspaceEvent | "page"
/**
 * Where what is typed for an event is kept. A date of a series is known by its name: an
 * undo gives it another id, and a move another day. An event that is no date of a series
 * is known by its id.
 */
const textKeyOf = ({ key, personalId, dateOf }: WorkspaceEvent) =>
  personalId === undefined
    ? key
    : keyOfDate(
        dateOf ? { id: dateOf.event, day: dateOf.day } : { id: personalId },
      )

const placeKeyOf = (place: TaskPlace) =>
  place === "page" ? place : textKeyOf(place)

type NewText = {
  text: string
  event: string | undefined
  /** Typed for an event that showed once: it goes with it when it starts to repeat. */
  isOnce: boolean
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
  place === textKeyOf(event) ||
  ("personalEvent" in owner && owner.personalEvent === event.personalId)

/**
 * The text for this event, and where it is kept. Only the one of its own name `isSure`. An
 * event that shows once has only one field: it also shows the text of a date that is gone,
 * and only the student can save it there.
 */
function findNewText(
  newTexts: ReadonlyMap<string, NewText>,
  event: WorkspaceEvent,
) {
  const key = textKeyOf(event)
  const here = newTexts.get(key)
  if (here) return { key, kept: here, isSure: true }
  const { personalId, day, repeat } = event
  if (personalId === undefined) return null
  const isFirst =
    repeat?.rule && !repeat.isOwn && firstNameOf(repeat.rule) === day
  const others = [...newTexts].filter(
    ([, kept]) =>
      kept.event === personalId &&
      // An event that starts to repeat is the first date of its series.
      (day === undefined || (isFirst && kept.isOnce)),
  )
  const [other] = others.sort(
    ([, a], [, b]) => Number(b.isOnce) - Number(a.isOnce),
  )
  return other
    ? { key: other[0], kept: other[1], isSure: other[1].isOnce }
    : null
}

/** Two events can answer to one name: nobody knows for which one a text was typed. */
function isNameShared({ dateOf }: WorkspaceEvent) {
  if (!dateOf) return false
  const { personalEvents, dateMarks: marks } = useWorkspaceStore.getState()
  const events = personalEvents.map(toDatedEvent)
  return eventsOfDate({ events, marks }, dateOf, intlClock).length > 1
}

/**
 * An undo makes a deleted event again, and its tasks, under new ids. What was being typed
 * in a task goes on in the one that takes its place. Says whether there was any.
 */
function resumeDrafts(
  drafts: Map<string, Draft>,
  event: WorkspaceEvent,
  tasks: readonly Task[],
): boolean {
  if (drafts.size === 0) return false
  const { personalEvents } = useWorkspaceStore.getState()
  const ids = new Set(personalEvents.map(({ id }) => id))
  let isAny = false
  for (const [id, draft] of drafts) {
    const { owner, text } = draft.task
    const isGone = "personalEvent" in owner && !ids.has(owner.personalEvent)
    if (!isGone || draft.saving || draft.place !== textKeyOf(event)) continue
    const task = tasks.find((one) => one.text === text && !drafts.has(one.id))
    if (!task) continue
    drafts.delete(id)
    drafts.set(task.id, { ...draft, task })
    isAny = true
  }
  return isAny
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
  /** By `textKeyOf` their event. */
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
      return found?.isSure && !isNameShared(event) ? found.kept.text : ""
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
      newTexts.current.set(key, { ...kept, text })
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
          newTexts.current.set(textKeyOf(event), {
            text,
            event: personalId,
            isOnce: day === undefined,
          })
      },
      /** The open event has another name: what is typed for it goes with it. */
      follow: (from: WorkspaceEvent, to: WorkspaceEvent) => {
        const [old, key] = [textKeyOf(from), textKeyOf(to)]
        if (old === key) return
        for (const draft of drafts.current.values())
          if (draft.place === old) draft.place = key
        const kept = newTexts.current.get(old)
        if (!kept || newTexts.current.has(key)) return
        newTexts.current.delete(old)
        const isOnce = to.day === undefined
        newTexts.current.set(key, { ...kept, event: to.personalId, isOnce })
      },
      resume: (event: WorkspaceEvent, tasks: readonly Task[]) => {
        if (resumeDrafts(drafts.current, event, tasks)) publish()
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
