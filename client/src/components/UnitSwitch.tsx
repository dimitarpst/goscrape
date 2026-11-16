import { ArrowLeftRight } from "lucide-react"
import { toggleUnitMode, useValueFormat } from "@/lib/unitMode"
import { cn } from "@/lib/utils"

/**
 * One tap between € per diamond and diamonds per €. Every price on every
 * screen follows, and the choice is remembered.
 */
export function UnitSwitch({ gameId, className }: { gameId: string; className?: string }) {
  const value = useValueFormat(gameId)
  return (
    <button
      type="button"
      onClick={toggleUnitMode}
      title={`Show ${value.other} instead`}
      aria-label={`Show ${value.other} instead`}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
        className,
      )}
    >
      <ArrowLeftRight className="size-3.5" strokeWidth={2} />
      {value.other}
    </button>
  )
}
