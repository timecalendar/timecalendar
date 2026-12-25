import Box from "@mui/material/Box"
import { useState } from "react"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import type { WorkspaceEvent } from "../../types"
import { EventDetailSheet } from "../EventDetailSheet/EventDetailSheet"
import { HiddenClassesButtonUI } from "./HiddenClassesButtonUI"
import { HiddenClassesSheet } from "./HiddenClassesSheet"

export type HiddenClassesStoryProps = {
  /** The list is open when the story starts. */
  listOpen?: boolean
}

/** For the stories: the classes, their details and the list of hidden ones. */
export function HiddenClassesStory({
  listOpen = false,
}: HiddenClassesStoryProps) {
  const { events, distinctSubjects, hidden } = useWorkspaceEvents()
  const [selected, setSelected] = useState<WorkspaceEvent | null>(null)
  const [isListOpen, setListOpen] = useState(listOpen)
  return (
    <Box component="main" sx={{ p: 4, maxWidth: 320 }}>
      <ul>
        {events.once.map((event) => (
          <li key={event.key}>
            <button type="button" onClick={() => setSelected(event)}>
              {event.title} {event.start.slice(8, 10)}
            </button>
          </li>
        ))}
      </ul>
      <HiddenClassesButtonUI
        count={hidden.names.length + hidden.classes.length}
        onOpen={() => setListOpen(true)}
      />
      <EventDetailSheet
        editable
        event={selected}
        open={selected !== null}
        occurrenceCount={
          distinctSubjects.find(
            ({ rawTitle }) => rawTitle === selected?.originalTitle,
          )?.occurrences ??
          events.once.filter(({ title }) => title === selected?.title).length
        }
        onClose={() => setSelected(null)}
        onHidden={() => setSelected(null)}
      />
      <HiddenClassesSheet
        open={isListOpen}
        hidden={hidden}
        onClose={() => setListOpen(false)}
      />
    </Box>
  )
}
