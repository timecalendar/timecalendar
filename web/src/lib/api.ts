import { Configuration } from "@timecalendar/api-client"
import type { BaseAPI } from "@timecalendar/api-client/dist/base"
import axios from "axios"
import { version } from "../../package.json"
import { getPublicEnv } from "./env"

/** Names the website to the server, from the browser and from the web server. */
const CLIENT_HEADERS = {
  "TimeCalendar-Client": `TimeCalendar/${version} (web)`,
}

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
