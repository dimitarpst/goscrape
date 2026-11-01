import { useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp } from "lucide-react"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { SortHeader } from "@/components/SortHeader"
import { Thumb } from "@/components/Thumb"
import { formatDiamonds, formatEuro, formatPpd, parsePpd, parseQuantity } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { compareNumbers, nextSort, type SortState } from "@/lib/sort"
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

const PACK: SortState = { key: "pack", dir: "asc" }

/**
 * The whole market in one grid: a row per pack, a column per seller, the
 * price you pay in every cell. The cheapest cell of each row is boxed in the
 * accent so the winner reads at a glance. Click "Pack" to order by size, or a
 * seller to order by that seller's value, best first.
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

  const [chosen, setChosen] = useState<SortState>(PACK)
  // A seller that left the market (a game switch) falls back to the pack order.
  const sort =
    chosen.key === "pack" || sellers.some((seller) => seller.sellerId === chosen.key) ? chosen : PACK

  const sorted = useMemo(() => {
    const quantity = (row: MatrixRow) => parseQuantity(row.quantity)
    const value = (row: MatrixRow) => {
      const cell = row.cells[sort.key]
      return cell ? parsePpd(cell.pricePerUnit) : null
    }
    return [...rows].sort((a, b) =>
      sort.key === "pack"
        ? compareNumbers(sort.dir, quantity(a), quantity(b))
        : compareNumbers(sort.dir, value(a), value(b)) ||
          compareNumbers("asc", quantity(a), quantity(b)),
    )
  }, [rows, sort])

  return (
    <Group title={title} action={action} scroll={scroll} className={className}>
      <div
        className="sticky top-0 z-10 grid items-end gap-4 bg-surface px-3 pt-1 pb-3"
        style={{ gridTemplateColumns: columns }}
      >
        <SortHeader
          label="Pack"
          active={sort.key === "pack"}
          dir={sort.key === "pack" ? sort.dir : "asc"}
          onClick={() => setChosen(nextSort(sort, "pack"))}
        />
        {sellers.map((seller) => {
          const active = sort.key === seller.sellerId
          const Arrow = active && sort.dir === "desc" ? ArrowDown : ArrowUp
          return (
            <button
              key={seller.sellerId}
              type="button"
              onClick={() => setChosen(nextSort(sort, seller.sellerId))}
              aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
              title={`Sort by ${seller.name}'s value`}
              className="group -mx-2 flex min-w-0 items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-colors hover:bg-foreground/8"
            >
              <Avatar name={seller.name} />
              <span className="truncate text-base leading-6 font-medium">{seller.name}</span>
              <Arrow
                className={cn(
                  "size-4 shrink-0 transition-opacity",
                  active ? "text-foreground opacity-100" : "text-quiet opacity-0 group-hover:opacity-60",
                )}
                strokeWidth={2.25}
              />
            </button>
          )
        })}
      </div>

      {sorted.map((row) => (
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
                <span key={seller.sellerId} className="px-2.5 text-sm text-quiet">
                  Not sold
                </span>
              )
            }
            const classes = cn(
              "inline-flex max-w-full min-w-0 flex-col rounded-xl px-2.5 py-1.5 transition-colors",
              cheapest
                ? "bg-primary-container text-primary-container-foreground"
                : "text-foreground",
              cell.url &&
                (cheapest
                  ? "hover:bg-[color-mix(in_oklab,var(--primary-container),var(--on-primary-container)_10%)]"
                  : "hover:bg-foreground/8"),
            )
            const content = (
              <>
                <span className="tabular block truncate text-lg leading-7 font-medium">
                  {formatEuro(cell.price)}
                </span>
                <span
                  className={cn(
                    "tabular block truncate text-sm leading-5",
                    cheapest ? "opacity-80" : "text-muted-foreground",
                  )}
                >
                  {formatPpd(cell.pricePerUnit)} {unit}
                </span>
              </>
            )
            return (
              <span key={seller.sellerId} className="flex min-w-0">
                {cell.url ? (
                  <a href={cell.url} target="_blank" rel="noopener noreferrer" className={classes}>
                    {content}
                  </a>
                ) : (
                  <span className={classes}>{content}</span>
                )}
              </span>
            )
          })}
        </div>
      ))}
    </Group>
  )
}
