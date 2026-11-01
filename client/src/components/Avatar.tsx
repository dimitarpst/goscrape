import { cn } from "@/lib/utils"

/** A letter in a circle, the way gocast and gobrick mark a PC or a site. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const letter = name.trim().charAt(0).toUpperCase() || "?"
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full bg-surface-high text-sm font-medium text-foreground",
        className,
      )}
    >
      {letter}
    </span>
  )
}
