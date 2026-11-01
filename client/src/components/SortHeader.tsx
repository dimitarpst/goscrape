import { ArrowDown, ArrowUp } from "lucide-react"
import type { SortDir } from "@/lib/sort"
import { cn } from "@/lib/utils"

/**
 * A column heading that sorts the list. The active one shows which way it
 * runs; the others hint at it on hover. Sits in the small-caps header row.
 */
export function SortHeader({
  label,
  active,
  dir,
  onClick,
  align = "left",
  className,
}: {
  label: string
  active: boolean
  dir: SortDir
  onClick: () => void
  align?: "left" | "right"
  className?: string
}) {
  const Arrow = dir === "asc" ? ArrowUp : ArrowDown
  return (
    <button
      type="button"
      onClick={onClick}
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}
      className={cn(
        "group inline-flex max-w-full items-center gap-1 rounded-md text-xs font-medium tracking-wide uppercase transition-colors",
        active ? "text-foreground" : "text-quiet hover:text-muted-foreground",
        align === "right" && "flex-row-reverse",
        className,
      )}
    >
      <span className="truncate">{label}</span>
      <Arrow
        className={cn(
          "size-3.5 shrink-0 transition-opacity",
          active ? "opacity-100" : "opacity-0 group-hover:opacity-60",
        )}
        strokeWidth={2.25}
      />
    </button>
  )
}
