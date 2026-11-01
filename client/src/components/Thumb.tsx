import { CurrencyIcon } from "@/components/CurrencyIcon"
import { cn } from "@/lib/utils"

/** The listing's own artwork in a rounded tile, like gobrick's app icons. Falls back to the currency. */
export function Thumb({
  src,
  gameId,
  className,
}: {
  src?: string | null
  gameId: string
  className?: string
}) {
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-high",
        className,
      )}
    >
      {src ? (
        <img src={src} alt="" className="size-full object-cover" loading="lazy" decoding="async" />
      ) : (
        <CurrencyIcon gameId={gameId} size="md" />
      )}
    </span>
  )
}
