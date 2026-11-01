import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** A card with its title inside, like gobrick's "Blocked apps". Rows go in the body. */
export function Group({
  title,
  action,
  children,
  className,
  scroll = false,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  /** On wide screens, take the remaining height and scroll the body inside the card. */
  scroll?: boolean
}) {
  return (
    <section
      className={cn(
        "animate-enter flex w-full flex-col rounded-3xl bg-surface p-5",
        scroll && "lg:min-h-0 lg:flex-1",
        className,
      )}
    >
      {(title || action) && (
        <div className="flex shrink-0 items-center justify-between gap-3 pb-3">
          {title ? <h2 className="text-lg leading-7 font-medium lg:text-xl">{title}</h2> : <span />}
          {action}
        </div>
      )}
      <div className={cn("-mx-2", scroll && "lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-0")}>
        {children}
      </div>
    </section>
  )
}
