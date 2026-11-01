import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Every screen is a status pane plus content. On a phone they stack in one
 * column; from lg up the pane sits on the left and stays put while the content
 * scrolls, like gobrick's Windows app.
 */
export function Screen({
  aside,
  children,
  fill = false,
}: {
  aside: ReactNode
  children: ReactNode
  /** Make the screen exactly one viewport tall, for the chat. */
  fill?: boolean
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-x-14 xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-x-20",
        fill ? "flex h-svh flex-col lg:h-auto lg:min-h-svh" : "lg:min-h-svh",
      )}
    >
      <aside className="mx-auto w-full max-w-lg shrink-0 lg:sticky lg:top-0 lg:mx-0 lg:flex lg:h-svh lg:max-w-none lg:flex-col lg:py-8">
        {aside}
      </aside>
      <main
        className={cn(
          "mx-auto w-full max-w-lg lg:mx-0 lg:max-w-3xl lg:py-8",
          fill && "flex min-h-0 flex-1 flex-col lg:h-svh",
        )}
      >
        {children}
      </main>
    </div>
  )
}
