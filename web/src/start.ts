import { createCsrfMiddleware, createStart } from "@tanstack/react-start"

// TanStack Start protects the server functions against other sites by itself
// only while this file does not exist: without this middleware, a page of
// another site could delete the account of a signed-in student.
const refuseOtherSites = createCsrfMiddleware({
  filter: ({ handlerType }) => handlerType === "serverFn",
})

export const startInstance = createStart(() => ({
  requestMiddleware: [refuseOtherSites],
}))
