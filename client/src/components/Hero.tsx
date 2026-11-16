import type { ReactNode } from "react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Skeleton } from "@/components/Skeleton"
import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

export interface HeroChip {
  value: ReactNode
  label?: ReactNode
}

function textKey(node: ReactNode) {
  return typeof node === "string" || typeof node === "number" ? String(node) : "node"
}

/**
 * The one fact a screen is about, the way gocast shows the PC name and
 * "Casting" under it: a brand tile, a big bold title, a coloured status
 * line, small print and a chip. Text fades in when it changes; while the
 * first load is under way the lines are placeholders.
 */
export function Hero({
  gameId,
  title,
  status,
  tone = "primary",
  line,
  chip,
  busy,
  loading,
  compact = false,
  className,
}: {
  gameId: string
  title: ReactNode
  status?: ReactNode
  tone?: "primary" | "error" | "muted"
  line?: ReactNode
  chip?: HeroChip | null
  busy?: boolean
  loading?: boolean
  /** A smaller tile and title, for screens where the content matters more. */
  compact?: boolean
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "gap-3" : "gap-5", className)}>
      <div
        className={cn(
          "grid place-items-center bg-surface-highest",
          compact
            ? "size-14 rounded-[15px] shadow-[0_10px_24px_rgba(0,0,0,0.4)]"
            : "size-28 rounded-[29px] shadow-[0_18px_40px_rgba(0,0,0,0.45)]",
        )}
      >
        <CurrencyIcon gameId={gameId} size={compact ? "lg" : "hero"} />
      </div>
      {loading ? (
        <div className="flex flex-col items-center gap-3 py-1">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-4 w-56" />
        </div>
      ) : (
        <div key={textKey(title) + textKey(status)} className="animate-enter space-y-1">
          <p
            className={cn(
              "tabular flex items-center justify-center gap-3 font-bold tracking-[-0.01em]",
              compact ? "text-2xl leading-8" : "text-4xl leading-10",
            )}
          >
            {busy && <Spinner className="size-6" />}
            {title}
          </p>
          {status && (
            <p
              className={cn(
                compact ? "text-lg leading-7 font-medium" : "text-2xl leading-8 font-medium",
                tone === "primary" && "text-primary",
                tone === "error" && "text-error",
                tone === "muted" && "text-muted-foreground",
              )}
            >
              {status}
            </p>
          )}
          {line && <p className="pt-1 text-sm leading-5 text-muted-foreground">{line}</p>}
        </div>
      )}
      {chip && !loading && (
        <p className="animate-enter flex items-baseline gap-2 rounded-2xl bg-surface px-5 py-3">
          <span className="text-lg leading-7 font-medium">{chip.value}</span>
          {chip.label && <span className="text-base text-muted-foreground">{chip.label}</span>}
        </p>
      )}
    </div>
  )
}
