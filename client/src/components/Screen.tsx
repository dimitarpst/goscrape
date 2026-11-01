import { useState, type ReactNode } from "react"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { cn } from "@/lib/utils"

const SIDEBAR_KEY = "goscrape_sidebar"

function rememberedOpen() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) !== "closed"
  } catch {
    return true
  }
}

/**
 * Every screen is a status pane plus content. On a phone they stack in one
 * column that scrolls. From lg up it works like gobrick's Windows app: the
 * pane sits on the left, the content fills the window height, and the cards
 * scroll inside themselves rather than the page. The pane tucks away behind
 * a handle in the gutter when the content needs the width; the choice sticks.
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
  const [open, setOpen] = useState(rememberedOpen)
  const toggle = () => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "open" : "closed")
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }
  const Handle = open ? PanelLeftClose : PanelLeftOpen

  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[96rem] px-4 sm:px-6 lg:grid lg:h-svh lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-x-12 lg:px-8 lg:transition-[grid-template-columns] lg:duration-200 lg:ease-out xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-x-16",
        fill && "flex h-svh flex-col",
      )}
      // Folded, the pane's column closes and the handle sits alone in the gutter.
      style={open ? undefined : { gridTemplateColumns: "0rem minmax(0, 1fr)" }}
    >
      <aside className="relative mx-auto w-full max-w-lg shrink-0 lg:mx-0 lg:h-svh lg:max-w-none lg:py-8">
        <div
          className={cn(
            "flex h-full flex-col lg:transition-opacity lg:duration-200",
            !open && "lg:invisible lg:opacity-0",
          )}
          aria-hidden={!open}
        >
          {aside}
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-label={open ? "Hide the side pane" : "Show the side pane"}
          title={open ? "Hide the side pane" : "Show the side pane"}
          className="absolute top-8 -right-10 z-20 hidden size-8 place-items-center rounded-full bg-surface text-quiet transition-colors hover:bg-surface-high hover:text-foreground lg:grid xl:-right-12"
        >
          <Handle className="size-4" strokeWidth={1.75} />
        </button>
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
