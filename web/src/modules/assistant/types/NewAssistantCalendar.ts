/** A calendar to create from the iCal URL the assistant helped find. */
export type NewAssistantCalendar = {
  url: string
  name: string
  schoolId: string | undefined
  schoolName: string | undefined
}

/** A calendar the backend created, identified by its private token. */
export type CreatedCalendar = {
  token: string
}
