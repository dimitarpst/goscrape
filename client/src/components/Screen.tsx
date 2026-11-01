import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Every screen is a status pane plus content. On a phone they stack in one
 * column that scrolls. From lg up it works like gobrick's Windows app: the
 * pane sits on the left, the content fills the window height, and the cards
 * scroll inside themselves rather than the page.
 */
export function Screen({
  aside,
  children,
  fill = false,
}: {
  aside: ReactNode
  children: ReactNode
  /** Make the phone layout exactly one viewport tall too, for the chat. */
  fill?: boolean
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[96rem] px-4 sm:px-6 lg:grid lg:h-svh lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-x-12 lg:px-8 xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-x-16",
        fill && "flex h-svh flex-col",
      )}
    >
      <aside className="mx-auto w-full max-w-lg shrink-0 lg:mx-0 lg:flex lg:h-svh lg:max-w-none lg:flex-col lg:py-8">
        {aside}
      </aside>
      <main
        className={cn(
          "mx-auto w-full max-w-lg lg:mx-0 lg:flex lg:h-svh lg:max-w-none lg:min-w-0 lg:flex-col lg:gap-4 lg:py-8",
          fill && "flex min-h-0 flex-1 flex-col",
        )}
      >
        {children}
      </main>
    </div>
  )
}
