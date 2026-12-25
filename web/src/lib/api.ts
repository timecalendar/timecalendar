import { Configuration } from "@timecalendar/api-client"
import type { BaseAPI } from "@timecalendar/api-client/dist/base"
import axios from "axios"
import { version } from "../../package.json"
import { getPublicEnv } from "./env"

/** Names the website to the server, from the browser and from the web server. */
const CLIENT_HEADERS = {
  "TimeCalendar-Client": `TimeCalendar/${version} (web)`,
}

/**
 * For the creation of a calendar. The server tries a slow school again for up
 * to 13 seconds, and leaving before its answer would lose the calendar.
 */
export const IMPORT_TIMEOUT_MS = 15_000

const axiosInstance = axios.create({
  timeout: 10_000,
  headers: CLIENT_HEADERS,
})

/** A generated API client pointed at the backend of the running environment. */
export const createApiInstance = <T extends typeof BaseAPI>(
  BaseApi: T,
  headers?: Record<string, string>,
): InstanceType<T> =>
  new BaseApi(
    new Configuration({ baseOptions: headers ? { headers } : {} }),
    getPublicEnv("VITE_BACKEND_URL"),
    axiosInstance,
  ) as InstanceType<T>
