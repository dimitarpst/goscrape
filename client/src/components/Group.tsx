import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

/** A card with its title inside, like gobrick's "Blocked apps". Rows go in the body. */
export function Group({
  title,
  action,
  children,
  className,
  bodyClassName,
  scroll = false,
  collapsed = false,
  onToggle,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  /** Extra classes for the body, e.g. to let a wide grid scroll sideways. */
  bodyClassName?: string
  /** On wide screens, take the remaining height and scroll the body inside the card. */
  scroll?: boolean
  /** With `onToggle`, the card folds down to its title row. */
  collapsed?: boolean
  onToggle?: () => void
}) {
  const collapsible = onToggle !== undefined
  const body = (
    <div
      className={cn(
        "-mx-2",
        scroll && "lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-0",
        bodyClassName,
      )}
    >
      {children}
    </div>
  )

  return (
    <section
      className={cn(
        "animate-enter flex w-full flex-col rounded-3xl bg-surface p-5",
        scroll && "lg:min-h-0 lg:flex-1",
        className,
      )}
    >
      {(title || action || collapsible) && (
        <div
          className={cn(
            "flex shrink-0 items-center justify-between gap-3",
            !(collapsible && collapsed) && "pb-3",
          )}
        >
          {collapsible ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={!collapsed}
              className="group -my-1 -ml-2 flex min-w-0 items-center gap-1.5 rounded-xl py-1 pr-2 pl-2 text-left transition-colors hover:bg-foreground/8"
            >
              <h2 className="truncate text-lg leading-7 font-medium lg:text-xl">{title}</h2>
              <ChevronDown
                className={cn(
                  "size-5 shrink-0 text-quiet transition-transform duration-200 group-hover:text-foreground",
                  collapsed && "-rotate-90",
                )}
                strokeWidth={1.75}
              />
            </button>
          ) : title ? (
            <h2 className="text-lg leading-7 font-medium lg:text-xl">{title}</h2>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
      {collapsible ? (
        <div
          className="grid transition-[grid-template-rows] duration-200 ease-out"
          style={{ gridTemplateRows: collapsed ? "0fr" : "1fr" }}
        >
          <div className="min-h-0 overflow-hidden">{body}</div>
        </div>
      ) : (
        body
      )}
    </section>
  )
}
