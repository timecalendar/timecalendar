// The types of tokens.mjs, for the TypeScript tests that use it.

export const KEYCLOAK_URL: string
export const PASSWORD: string

export function admin<T = unknown>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T>
export function createRealm(options?: {
  accessSeconds?: number
  idleSeconds?: number
}): Promise<string>
export function dropRealm(realm: string): Promise<void>
export function newAddress(): string
export function createStudent(options?: {
  realm?: string
  email?: string
}): Promise<{ id: string; email: string }>
/** Signs in through the real pages, as the apps do. */
export function signIn(options?: {
  realm?: string
  email?: string
  password?: string
  method?: "password" | "google" | "apple"
  client?: "phone" | "web"
}): Promise<{
  access_token: string
  refresh_token: string
  issuer: string
  sub: string
}>
