import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { Avatar } from "@/components/Avatar"
import { Skeleton } from "@/components/Skeleton"
import { cn } from "@/lib/utils"

export interface SellerTileData {
  sellerId: string
  name: string
  /** The line that matters, e.g. the best price per unit. */
  value?: ReactNode
  /** What that price buys, e.g. "1,050 diamonds for €15.08". */
  note?: ReactNode
  /** Small print, e.g. "13 listings · 2 h ago". */
  meta?: ReactNode
  to: string
  highlight?: boolean
  /** The name is known but the prices aren't yet: placeholder lines under it. */
  loading?: boolean
}

/**
 * Sellers as tiles that grow to share the card's width: a big avatar, the
 * name, the price that matters and what it buys. Three sellers get three
 * big tiles, not three small ones.
 */
export function SellerTiles({
  tiles,
  trailing,
  className,
}: {
  tiles: SellerTileData[]
  /** An extra tile at the end, such as "Add seller". */
  trailing?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2 lg:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]",
        className,
      )}
    >
      {tiles.map((tile) => (
        <Link
          key={tile.sellerId}
          to={tile.to}
          // concentric with Group: 28 − 16 (p-5 less -mx-2 plus the callers' px-1) is under half
          // of 28, so it eases from 14 toward its own 24 → 14.5
          className="flex flex-col items-center gap-1 rounded-[14px] px-3 py-4 text-center transition-colors hover:bg-foreground/8 lg:py-6"
        >
          <Avatar name={tile.name} className="mb-2 size-14 text-xl lg:size-16 lg:text-2xl" />
          <span className="w-full truncate text-base leading-6 font-medium lg:text-lg lg:leading-7">
            {tile.name}
          </span>
          {tile.loading && (
            <span className="flex w-full flex-col items-center gap-2 pt-1" aria-hidden>
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-20" />
            </span>
          )}
          {!tile.loading && tile.value !== undefined && (
            <span
              className={cn(
                "tabular text-sm leading-5 lg:text-base lg:leading-6",
                tile.highlight ? "text-primary" : "text-foreground",
              )}
            >
              {tile.value}
            </span>
          )}
          {tile.note !== undefined && (
            <span className="w-full truncate text-xs leading-4 text-muted-foreground lg:text-sm lg:leading-5">
              {tile.note}
            </span>
          )}
          {tile.meta !== undefined && (
            <span className="w-full truncate text-xs leading-4 text-quiet">{tile.meta}</span>
          )}
        </Link>
      ))}
      {trailing}
    </div>
  )
}
