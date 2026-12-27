import {
  type DateMove,
  isMovedBy,
  type SeenDate,
} from "@timecalendar/client-core/events"
import {
  cleanTaskText,
  validateTaskText,
} from "@timecalendar/client-core/tasks"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  type SavedEdit,
  useWorkspaceStore,
  workspaceActions,
} from "../store/calendarStore"
import {
  dateOfTasks,
  eventsNamed,
  findOnDay,
  hasOwnDate,
} from "../store/seriesEdits"
import { newId } from "../store/workspaceEdits"
import type { WorkspaceEvent } from "../types"
import { browserClock } from "./dateHelpers"
import { keyOfDate, seenDateOf } from "./personalEvents"
import type { Task } from "./tasks"

/** Where a text is typed: the page of the tasks, or the details of an event. */
export type TaskPlace = WorkspaceEvent | "page"
const placeKeyOf = (place: TaskPlace) => (place === "page" ? place : place.key)

/**
 * The field that shows a new text again. A date of a series is known by its name: an undo
 * gives it another id, and a move another day. Any other event is known by its id. It never
 * says where the text is saved.
 */
const newTextKeyOf = ({ key, personalId, dateOf }: WorkspaceEvent) =>
  personalId === undefined
    ? key
    : keyOfDate(
        dateOf ? { id: dateOf.event, day: dateOf.day } : { id: personalId },
      )

/** What an edit of this page takes with the date that it moves. */
type OnDate = { on: SeenDate | undefined }

type NewText = OnDate & {
  /** The one of its task, once saved. */
  id: string
  /** `newTextKeyOf` the date where it was typed or submitted last. */
  key: string
  text: string
  /** The date that it was typed on, for an event of the student: it is saved there alone. */
  on: SeenDate | undefined
  /** Another part of its series had a date of the same name, which is another date. */
  isShared: boolean
  /** The student knows that it waits in its field. */
  isTold?: boolean
}

type Draft = {
  text: string
  task: Task
  /** The date where it shows, for a task of an event of the student. */
  on: SeenDate | null
  place: string
  saving?: { text: string; done: Promise<boolean> }
  /** Its id once saved, when another tab removed the task meanwhile. */
  newId: string
  isTold?: boolean
}

const placeOn = (event: WorkspaceEvent) =>
  event.personalId === undefined
    ? undefined
    : seenDateOf(event.personalId, event)

/** Whether two parts of a series have a date of this name, until an edit separates them. */
const isShared = (event: WorkspaceEvent) =>
  event.dateOf !== undefined &&
  eventsNamed(useWorkspaceStore.getState(), event.dateOf).length > 1

/**
 * The one rule of which field shows a text, and takes it: the one of the date that it was
 * typed on. That date can have another hour, or an event of its own. Its series can have
 * another family since, and then only the same start says that it is the same date.
 */
const isTextOf = (
  { key, on, isShared: wasShared }: NewText,
  event: WorkspaceEvent,
) => {
  const { personalId, dateOf: name, repeat, start } = event
  const isNamed = key === newTextKeyOf(event)
  if (!on?.name || !name || on.name.day !== name.day) return isNamed
  const isIt = on.event === personalId
  const isOfIt = on.event === name.event
  const isAtStart = on.shownAt.getTime() === Date.parse(start)
  if (!isNamed) return (isIt || isOfIt) && isAtStart
  if (isIt) return true
  const isElsewhere = hasOwnDate(useWorkspaceStore.getState(), on.event, name)
  if (!wasShared) return !isElsewhere
  return (!repeat || repeat.isOwn) && (isOfIt || (isAtStart && !isElsewhere))
}

const dateOf = ({ owner }: Task) =>
  "personalEvent" in owner
    ? dateOfTasks(useWorkspaceStore.getState(), owner.personalEvent)
    : null

/** Whether a text that waits can be saved by itself: its date is there again, on its day. */
const isBack = (on: SeenDate | null | undefined) =>
  Boolean(on && findOnDay(useWorkspaceStore.getState(), on))

/** Whether the last edit was refused because its event is no longer what was seen. */
const wasRefused = () =>
  useWorkspaceStore.getState().failure?.reason === "eventChanged"

const { isSameDay } = browserClock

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
  const newTexts = useRef(new Set<NewText>())
  /** The texts that are being added: no list shows them yet. */
  const adding = useRef(new Set<NewText>())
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
        if (!saved?.value) {
          draft.isTold = saved === null && wasRefused()
          return false
        }
        draft.task = { ...task, text: cleanTaskText(text) }
        // Not when the student went on typing, or gave it up, meanwhile.
        if (draft.text === text && drafts.current.get(id) === draft) cancel(id)
        return true
      }
      draft.saving = { text, done: write() }
      return draft.saving.done
    }

    /** The text in the field of this event: the last one typed there, then an older one. */
    const keptOf = (event: WorkspaceEvent) => {
      const texts = [...newTexts.current].filter((text) =>
        isTextOf(text, event),
      )
      const key = newTextKeyOf(event)
      return texts.find((text) => text.key === key) ?? texts[0]
    }

    const newTextOf = (event: WorkspaceEvent) => keptOf(event)?.text ?? ""

    /**
     * Null when it is not saved: the text goes back to its field. What the student submits
     * goes to the date on screen, and what is only left there to the one it was typed on.
     */
    const add = async (event: WorkspaceEvent, isLeft = false) => {
      const kept = keptOf(event)
      if (!kept || validateTaskText(kept.text)) return null
      newTexts.current.delete(kept)
      adding.current.add(kept)
      const saved = await workspaceActions.addTask(
        event,
        kept.text,
        isLeft ? kept.on : undefined,
        kept.id,
      )
      adding.current.delete(kept)
      if (saved?.value) return saved
      const key = newTextKeyOf(event)
      const since = keptOf(event)
      if (since?.key === key) {
        newTexts.current.delete(since)
        kept.text = `${kept.text}\n${since.text}`
      }
      // What closes by itself moves no text to another name.
      if (!isLeft) kept.key = key
      kept.isTold = saved === null && wasRefused()
      newTexts.current.add(kept)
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
        if (!draft) return
        draft.text = text
        delete draft.isTold
      },
      textOf: (id: string) => drafts.current.get(id)?.text ?? "",
      cancel,
      save,
      typeNew: (event: WorkspaceEvent, text: string) => {
        const kept = keptOf(event)
        if (kept) newTexts.current.delete(kept)
        if (text !== "")
          newTexts.current.add({
            id: newId(),
            key: newTextKeyOf(event),
            text,
            on: placeOn(event),
            isShared: isShared(event),
          })
      },
      /** Whether closing this event would say that a text of it is not saved. */
      isWaiting: (event: WorkspaceEvent) => {
        const kept = keptOf(event)
        const edits = [...drafts.current.values()].filter(
          (draft) => draft.place === event.key && !isSaved(draft),
        )
        return [...(kept ? [kept] : []), ...edits].some(({ isTold }) => !isTold)
      },
      /**
       * The open event is somewhere else, or has another id or name: what is typed shows
       * there. It is saved where it was typed: another hour of that day is the same date.
       */
      follow: (from: WorkspaceEvent, to: WorkspaceEvent) => {
        for (const draft of drafts.current.values())
          if (draft.place === from.key) {
            const { on } = draft
            const now = dateOf(draft.task)
            draft.place = to.key
            if (now && (!on || isSameDay(on.shownAt, now.shownAt)))
              draft.on = now
          }
        const kept = keptOf(from)
        if (!kept) return
        const [was, next] = [placeOn(from), placeOn(to)]
        if (kept.key !== newTextKeyOf(from)) {
          // Found by its start, under an old name: it stays there, at the start of now.
          if (kept.on && next && was?.event === next.event)
            kept.on = { ...kept.on, shownAt: next.shownAt }
          return
        }
        const there = keptOf(to)
        if (there && there !== kept) return
        kept.key = newTextKeyOf(to)
        // What was typed on another date, and is only shown here, stays its own.
        const isIt =
          kept.on &&
          was &&
          next &&
          isMovedBy(kept.on, { from: was, to: next }) &&
          was.event === next.event &&
          isSameDay(was.shownAt, next.shownAt)
        if (!isIt) return
        kept.on = next
        // The other part can come while the details are open.
        kept.isShared ||= isShared(to)
      },
      newTextOf,
      /** The tasks that this page adds or replaces for this event, and no list shows yet. */
      typedFor: (event: WorkspaceEvent): string[] => {
        const added = [...newTexts.current, ...adding.current].filter((text) =>
          isTextOf(text, event),
        )
        const replaced = [...drafts.current.values()].filter((draft) =>
          isOfEvent(draft, event),
        )
        return [
          ...added.map(({ id }) => id),
          ...replaced.map((draft) => draft.newId),
        ]
      },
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
        if (!(await add(event, true))) return "notSaved"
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
        // One message is for all that waits here, and says it once: the student then knows.
        let isTold = false
        const isKnown = (kept: Draft | NewText) => {
          if (isTold && kept.on) kept.isTold = true
          return kept.isTold && !isBack(kept.on)
        }
        for (const [id, draft] of own) {
          const error = validateTaskText(draft.text)
          if (error === "textRequired") cancel(id)
          else if (!isSaved(draft) && isKnown(draft)) continue
          else if (error) left.hasTooLong = true
          else if (!(await save(id))) isTold ||= draft.isTold === true
        }
        if (place === "page") return left
        const error = validateTaskText(newTextOf(place))
        if (error === "textTooLong") left.hasTooLong = true
        const kept = keptOf(place)
        if (!error && !(kept && isKnown(kept)))
          left.added = await add(place, true)
        return left
      },
    }
  }, [])

  /** An edit of this page, or its undo, moved a date: what is typed there goes too. */
  useEffect(() => {
    const carry = (move: DateMove) => {
      const { to } = move
      if (!to) return
      const texts = [
        ...drafts.current.values(),
        ...newTexts.current.values(),
        ...adding.current,
      ]
      for (const text of texts)
        if (text.on && isMovedBy(text.on, move)) text.on = to
    }
    return useWorkspaceStore.subscribe(({ moves }, { moves: before }) => {
      if (moves !== before) moves.slice(before.length).forEach(carry)
    })
  }, [])

  return useMemo(
    () => ({ ...actions, edited, savedAlone }),
    [actions, edited, savedAlone],
  )
}

export type TaskEditing = ReturnType<typeof useTaskEditing>
