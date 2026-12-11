import { Configuration } from "@timecalendar/api-client"
import type { BaseAPI } from "@timecalendar/api-client/dist/base"
import axios from "axios"
import { getPublicEnv } from "./env"

const axiosInstance = axios.create({ timeout: 10_000 })

/** A generated API client pointed at the backend of the running environment. */
export const createApiInstance = <T extends typeof BaseAPI>(
  BaseApi: T,
  headers?: Record<string, string>,
): InstanceType<T> =>
  new BaseApi(
    new Configuration({ baseOptions: headers ? { headers } : {} }),
    getPublicEnv("NEXT_PUBLIC_BACKEND_URL"),
    axiosInstance,
  ) as InstanceType<T>
