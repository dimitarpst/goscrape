import type { ReactNode } from "react"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { Thumb } from "@/components/Thumb"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { cn } from "@/lib/utils"

export interface MatrixSeller {
  sellerId: string
  name: string
}

export interface MatrixCell {
  price: string
  pricePerUnit: string
  url: string | null
}

export interface MatrixRow {
  key: string
  quantity: string
  imageUrl?: string | null
  cells: Record<string, MatrixCell | null>
  /** Which seller is cheapest for this pack. */
  cheapestSellerId: string | null
}

/**
 * The whole market in one grid: a row per pack, a column per seller, the
 * price you pay in every cell and the cheapest one in gold.
 */
export function PriceMatrix({
  rows,
  sellers,
  gameId,
  title,
  action,
  scroll,
  className,
}: {
  rows: MatrixRow[]
  sellers: MatrixSeller[]
  gameId: string
  title?: ReactNode
  action?: ReactNode
  scroll?: boolean
  className?: string
}) {
  const currency = getGameCurrencyLabels(gameId)
  const unit = currency.perUnitLabel.toLowerCase()
  const columns = `13rem repeat(${sellers.length}, minmax(0, 1fr))`

  return (
    <Group title={title} action={action} scroll={scroll} className={className}>
      <div
        className="sticky top-0 z-10 grid items-end gap-4 bg-surface px-3 pb-3 pt-1"
        style={{ gridTemplateColumns: columns }}
      >
        <span className="text-xs font-medium tracking-wide text-quiet uppercase">Pack</span>
        {sellers.map((seller) => (
          <span key={seller.sellerId} className="flex min-w-0 items-center gap-2.5">
            <Avatar name={seller.name} />
            <span className="truncate text-base leading-6 font-medium">{seller.name}</span>
          </span>
        ))}
      </div>

      {rows.map((row) => (
        <div
          key={row.key}
          className="grid items-center gap-4 rounded-2xl px-3 py-2.5"
          style={{ gridTemplateColumns: columns }}
        >
          <span className="flex min-w-0 items-center gap-3">
            <Thumb src={row.imageUrl} gameId={gameId} className="size-12" />
            <span className="truncate text-lg leading-7">
              <span className="font-medium">{formatDiamonds(row.quantity)}</span>{" "}
              <span className="text-sm text-muted-foreground">{currency.quantityPlural}</span>
            </span>
          </span>

          {sellers.map((seller) => {
            const cell = row.cells[seller.sellerId]
            const cheapest = row.cheapestSellerId === seller.sellerId
            if (!cell) {
              return (
                <span key={seller.sellerId} className="text-sm text-quiet">
                  Not sold
                </span>
              )
            }
            const content = (
              <>
                <span
                  className={cn(
                    "tabular block text-lg leading-7 font-medium",
                    cheapest && "text-primary",
                  )}
                >
                  {formatEuro(cell.price)}
                </span>
                <span className="tabular block text-sm leading-5 text-muted-foreground">
                  {formatPpd(cell.pricePerUnit)} {unit}
                </span>
              </>
            )
            return cell.url ? (
              <a
                key={seller.sellerId}
                href={cell.url}
                target="_blank"
                rel="noopener noreferrer"
                className="-mx-2 rounded-xl px-2 py-1 transition-colors hover:bg-foreground/8"
              >
                {content}
              </a>
            ) : (
              <span key={seller.sellerId}>{content}</span>
            )
          })}
        </div>
      ))}
    </Group>
  )
}
