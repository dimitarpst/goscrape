import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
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

interface Pane {
  open: boolean
  toggle: () => void
  /** A PaneToggle on the screen claims the handle; returns the release. */
  claim: () => () => void
}

const PaneContext = createContext<Pane | null>(null)

/**
 * The side pane's handle, for a card's title row (the main table's), so it
 * never costs a row or a strip of its own. Wide screens only.
 */
export function PaneToggle({ className }: { className?: string }) {
  const pane = useContext(PaneContext)
  const claim = pane?.claim
  useEffect(() => claim?.(), [claim])
  if (!pane) return null
  const Handle = pane.open ? PanelLeftClose : PanelLeftOpen
  const label = pane.open ? "Hide the side pane" : "Show the side pane"
  return (
    <button
      type="button"
      onClick={pane.toggle}
      aria-label={label}
      title={label}
      className={cn(
        "-my-1 -ml-1.5 hidden size-8 shrink-0 place-items-center rounded-full text-quiet transition-colors hover:bg-foreground/8 hover:text-foreground lg:grid",
        className,
      )}
    >
      <Handle className="size-4" strokeWidth={1.75} />
    </button>
  )
}

/**
 * Every screen is a status pane plus content. On a phone they stack in one
 * column that scrolls. From lg up it works like gobrick's Windows app: the
 * pane sits on the left, the content fills the window height, and the cards
 * scroll inside themselves rather than the page. The pane tucks away from a
 * handle in the main table's title row; the choice sticks. Screens without
 * such a table get the handle floating in the gutter instead.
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
  const [claims, setClaims] = useState(0)

  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? "open" : "closed")
      } catch {
        // Private mode: the choice lasts for this visit only.
      }
      return next
    })
  }, [])

  const claim = useCallback(() => {
    setClaims((count) => count + 1)
    return () => setClaims((count) => count - 1)
  }, [])

  const pane = useMemo(() => ({ open, toggle, claim }), [open, toggle, claim])
  const Handle = open ? PanelLeftClose : PanelLeftOpen

  return (
    <PaneContext.Provider value={pane}>
      <div
        className={cn(
          "mx-auto w-full max-w-[96rem] px-4 sm:px-6 lg:grid lg:h-svh lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-x-12 lg:px-8 lg:transition-[grid-template-columns] lg:duration-200 lg:ease-out xl:grid-cols-[24rem_minmax(0,1fr)] xl:gap-x-16",
          fill && "flex h-svh flex-col",
        )}
        // Folded, the pane's column closes. With the handle in a card, the gutter
        // closes too, so no empty strip is left; otherwise the handle keeps it.
        style={
          open
            ? undefined
            : { gridTemplateColumns: "0rem minmax(0, 1fr)", ...(claims > 0 ? { columnGap: 0 } : {}) }
        }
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
          {claims === 0 && (
            <button
              type="button"
              onClick={toggle}
              aria-label={open ? "Hide the side pane" : "Show the side pane"}
              title={open ? "Hide the side pane" : "Show the side pane"}
              className="absolute top-8 -right-10 z-20 hidden size-8 place-items-center rounded-full bg-surface text-quiet transition-colors hover:bg-surface-high hover:text-foreground lg:grid xl:-right-12"
            >
              <Handle className="size-4" strokeWidth={1.75} />
            </button>
          )}
        </aside>
        <main
          className={cn(
            "mx-auto w-full max-w-lg lg:mx-0 lg:flex lg:h-svh lg:max-w-none lg:min-w-0 lg:flex-col lg:gap-4 lg:overflow-y-auto lg:py-8",
            fill && "flex min-h-0 flex-1 flex-col",
          )}
        >
          {children}
        </main>
      </div>
    </PaneContext.Provider>
  )
}
