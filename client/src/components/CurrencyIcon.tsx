import { Gem } from "lucide-react"
import { getGameCurrencyIconUrl } from "@/lib/gameConfig"
import { cn } from "@/lib/utils"

const SIZE = {
  xs: "size-3.5",
  sm: "size-4",
  md: "size-5",
  lg: "size-6",
  xl: "size-10",
  hero: "size-16",
} as const

export function CurrencyIcon({
  gameId,
  size = "md",
  className,
}: {
  gameId: string
  size?: keyof typeof SIZE
  className?: string
}) {
  const url = getGameCurrencyIconUrl(gameId)
  if (!url) {
    return (
      <Gem
        aria-hidden
        className={cn(SIZE[size], "shrink-0 text-muted-foreground", className)}
        strokeWidth={1.5}
      />
    )
  }
  return (
    <img
      src={url}
      alt=""
      className={cn(SIZE[size], "shrink-0 object-contain", className)}
      loading="lazy"
      decoding="async"
    />
  )
}
