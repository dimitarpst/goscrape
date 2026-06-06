import { Package } from "lucide-react"
import { getGameCurrencyIconUrl } from "@/lib/gameConfig"
import { DEFAULT_GAME_ID } from "@/types"

interface CurrencyIconProps {
  gameId?: string
  src?: string | null
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "hero"
  className?: string
}

const SIZE_CLASS = {
  xs: "size-3.5",
  sm: "size-4",
  md: "size-8",
  lg: "size-10",
  xl: "size-12",
  "2xl": "size-14",
  hero: "size-16",
} as const

export function CurrencyIcon({
  gameId = DEFAULT_GAME_ID,
  src,
  size = "sm",
  className = "",
}: CurrencyIconProps) {
  const iconUrl = src ?? getGameCurrencyIconUrl(gameId)
  const sizeClass = SIZE_CLASS[size]

  if (!iconUrl) {
    return (
      <Package
        className={`${sizeClass} shrink-0 text-primary/70 ${className}`}
        aria-hidden
      />
    )
  }

  return (
    <img
      src={iconUrl}
      alt=""
      className={`${sizeClass} shrink-0 object-contain ${className}`}
      loading="lazy"
      decoding="async"
    />
  )
}
