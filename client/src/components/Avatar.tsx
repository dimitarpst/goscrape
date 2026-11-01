import { cn } from "@/lib/utils"

/** A letter in a circle on the secondary container, the way gocast marks a PC. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const letter = name.trim().charAt(0).toUpperCase() || "?"
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full bg-tonal text-sm font-medium text-tonal-foreground",
        className,
      )}
    >
      {letter}
    </span>
  )
}
