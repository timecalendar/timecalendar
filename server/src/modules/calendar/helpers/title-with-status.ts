import { CalendarEvent } from "modules/calendar/models/calendar-event.model"

/**
 * The title for the places that have no other way to say that a class is
 * cancelled: the Flutter app and the list of changes.
 */
export const titleWithStatus = ({
  title,
  fields,
}: Pick<CalendarEvent, "title"> & Partial<Pick<CalendarEvent, "fields">>) =>
  fields?.canceled === true ? `Annulé : ${title}` : title
