import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { Avatar } from "@/components/Avatar"
import { cn } from "@/lib/utils"

export interface SellerTileData {
  sellerId: string
  name: string
  /** The big line under the name, e.g. the best price per unit. */
  value?: ReactNode
  /** Small print, e.g. "wins 9 of 13" or "2 h ago". */
  note?: ReactNode
  to: string
  highlight?: boolean
}

/** Sellers as tiles in a flowing row, like gobrick's app tiles: a big avatar, the name, two facts. */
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
    <div className={cn("flex flex-wrap gap-2", className)}>
      {tiles.map((tile) => (
        <Link
          key={tile.sellerId}
          to={tile.to}
          className="flex w-36 flex-col items-center gap-2 rounded-2xl px-2 py-3 text-center transition-colors hover:bg-foreground/8"
        >
          <Avatar name={tile.name} className="size-12 text-lg" />
          <span className="w-full truncate text-sm leading-5 font-medium">{tile.name}</span>
          {tile.value !== undefined && (
            <span
              className={cn(
                "tabular -mt-1 text-sm leading-5",
                tile.highlight ? "text-primary" : "text-foreground",
              )}
            >
              {tile.value}
            </span>
          )}
          {tile.note !== undefined && (
            <span className="-mt-1 w-full truncate text-xs leading-4 text-muted-foreground">
              {tile.note}
            </span>
          )}
        </Link>
      ))}
      {trailing}
    </div>
  )
}
