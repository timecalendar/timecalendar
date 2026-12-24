import { type ComponentProps, useEffect, useRef } from "react"

/**
 * The title of a page that replaced another one. It takes the focus, since the
 * button that led here is gone. Not a button of this page: the key pressed twice
 * would answer unread.
 */
export function PageTitleUI({ children, ...props }: ComponentProps<"h1">) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [children])
  return (
    <h1 {...props} ref={title} tabIndex={-1} style={{ outline: "none" }}>
      {children}
    </h1>
  )
}
