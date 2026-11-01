import type { ReactNode } from "react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

/** The one fact a screen is about: a title, a big number, a line under it and a chip. */
export function Hero({
  title,
  number,
  gameId,
  line,
  chip,
  busy,
  className,
}: {
  title: ReactNode
  /** The big figure. Left out while there is nothing to show. */
  number?: ReactNode
  gameId?: string
  line?: ReactNode
  chip?: ReactNode
  busy?: boolean
  className?: string
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 text-center", className)}>
      <p className="flex items-center justify-center gap-2.5 text-2xl leading-8 font-medium">
        {busy && <Spinner />}
        {title}
      </p>
      {number !== undefined && (
        <p className="flex items-center justify-center gap-3">
          {gameId && <CurrencyIcon gameId={gameId} size="xl" />}
          <span className="tabular text-[2.75rem] leading-none font-medium tracking-[-0.02em] text-primary">
            {number}
          </span>
        </p>
      )}
      {line && <p className="text-sm leading-5 text-muted-foreground">{line}</p>}
      {chip && (
        <p className="mt-1 rounded-2xl bg-surface px-4 py-2 text-sm font-medium text-muted-foreground">
          {chip}
        </p>
      )}
    </div>
  )
}
