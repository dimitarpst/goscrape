import type { ReactNode } from "react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

export interface HeroChip {
  value: ReactNode
  label?: ReactNode
}

/**
 * The one fact a screen is about, the way gocast shows the PC name and
 * "Casting" under it: a brand tile, a big bold title, a coloured status
 * line, small print and a chip.
 */
export function Hero({
  gameId,
  title,
  status,
  tone = "primary",
  line,
  chip,
  busy,
  className,
}: {
  gameId: string
  title: ReactNode
  status?: ReactNode
  tone?: "primary" | "error" | "muted"
  line?: ReactNode
  chip?: HeroChip | null
  busy?: boolean
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center gap-5 text-center", className)}>
      <div className="grid size-28 place-items-center rounded-[29px] bg-surface-highest shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
        <CurrencyIcon gameId={gameId} size="hero" />
      </div>
      <div className="space-y-1">
        <p className="tabular flex items-center justify-center gap-3 text-4xl leading-10 font-bold tracking-[-0.01em]">
          {busy && <Spinner className="size-6" />}
          {title}
        </p>
        {status && (
          <p
            className={cn(
              "text-2xl leading-8 font-medium",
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
      {chip && (
        <p className="flex items-baseline gap-2 rounded-2xl bg-surface px-5 py-3">
          <span className="text-lg leading-7 font-medium">{chip.value}</span>
          {chip.label && <span className="text-base text-muted-foreground">{chip.label}</span>}
        </p>
      )}
    </div>
  )
}
