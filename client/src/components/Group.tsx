import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** A small muted heading over one rounded, borderless block of rows. */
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
    <section className={cn("w-full", className)}>
      {(title || action) && (
        <div className="flex items-end justify-between gap-3 pb-2 pl-4 pr-1">
          {title ? (
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
          ) : (
            <span />
          )}
          {action}
        </div>
      )}
      <div className="overflow-hidden rounded-xl bg-surface py-1">{children}</div>
    </section>
  )
}
