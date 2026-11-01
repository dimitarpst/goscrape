import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** A card with its title inside, like gobrick's "Blocked apps". Rows go in the body. */
export function Group({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn("w-full rounded-3xl bg-surface p-5", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 pb-3">
          {title ? <h2 className="text-lg leading-7 font-medium">{title}</h2> : <span />}
          {action}
        </div>
      )}
      <div className="-mx-2">{children}</div>
    </section>
  )
}
