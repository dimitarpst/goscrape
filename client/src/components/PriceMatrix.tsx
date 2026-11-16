import { Fragment, useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpRight } from "lucide-react"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { OneTimeBadge, type OneTimeOffer } from "@/components/OneTime"
import { PaneToggle } from "@/components/Screen"
import { SortHeader } from "@/components/SortHeader"
import { Thumb } from "@/components/Thumb"
import { PerUnit, Quantity } from "@/components/Units"
import { UnitSwitch } from "@/components/UnitSwitch"
import { formatEuro, parsePpd, parseQuantity } from "@/lib/format"
import { compareNumbers, nextSort, type SortState } from "@/lib/sort"
import { useValueFormat } from "@/lib/unitMode"
import { cn } from "@/lib/utils"

export interface MatrixSeller {
  sellerId: string
  name: string
}

export interface MatrixCell {
  price: string
  pricePerUnit: string
  url: string | null
  /** Works once per game account: gets a 1× tag. */
  oneTime?: OneTimeOffer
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
 * accent so the winner reads at a glance. Every column keeps the room a full
 * price needs; with many sellers the grid scrolls sideways under a pinned
 * pack column. Click "Pack" to order by size, or a seller to order by that
 * seller's value, best first.
 */
export function PriceMatrix({
  rows,
  sellers,
  gameId,
  title,
  action,
  scroll,
  paneToggle,
  onOneTime,
  className,
}: {
  rows: MatrixRow[]
  sellers: MatrixSeller[]
  gameId: string
  title?: ReactNode
  action?: ReactNode
  scroll?: boolean
  /** Put the side pane's handle in this card's title row. */
  paneToggle?: boolean
  /** A 1× tag was tapped: ask whether that one-time offer is used. */
  onOneTime?: (offer: OneTimeOffer) => void
  className?: string
}) {
  const value = useValueFormat(gameId)
  // Pack sizes and per-unit figures use icons instead of words, so columns stay narrow.
  const columns = `9rem repeat(${sellers.length}, minmax(8.75rem, 1fr))`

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

  // Say what a seller sort does: their packs, best value first.
  const sortedBy = sellers.find((seller) => seller.sellerId === sort.key)
  const heading =
    sortedBy && title ? (
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="shrink-0">{title}</span>
        <span className="truncate text-sm leading-5 font-normal text-muted-foreground">
          {sortedBy.name}'s best value first
        </span>
      </span>
    ) : (
      title
    )

  return (
    <Group
      title={heading}
      leading={paneToggle ? <PaneToggle /> : undefined}
      action={
        <div className="flex items-center gap-1">
          {action}
          <UnitSwitch gameId={gameId} />
        </div>
      }
      scroll={scroll}
      className={className}
      bodyClassName="overflow-x-auto"
    >
      <div className="grid w-fit min-w-full" style={{ gridTemplateColumns: columns }}>
        {/* Header row: pinned to the top, the pack corner pinned to the left too. */}
        <div className="sticky top-0 left-0 z-20 flex items-end bg-surface pt-1 pb-3 pl-3 pr-2">
          <SortHeader
            label="Pack"
            active={sort.key === "pack"}
            dir={sort.key === "pack" ? sort.dir : "asc"}
            onClick={() => setChosen(nextSort(sort, "pack"))}
          />
        </div>
        {sellers.map((seller) => {
          const active = sort.key === seller.sellerId
          // Best value first either way; the arrow follows the numbers on screen.
          const shown = value.shownDir(sort.dir)
          const Arrow = active && shown === "desc" ? ArrowDown : ArrowUp
          return (
            <div
              key={seller.sellerId}
              className="sticky top-0 z-10 flex min-w-0 items-end bg-surface px-1.5 pt-1 pb-3"
            >
              <button
                type="button"
                onClick={() => setChosen(nextSort(sort, seller.sellerId))}
                aria-sort={active ? (shown === "asc" ? "ascending" : "descending") : undefined}
                title={`Sort by ${seller.name}'s value`}
                className={cn(
                  "group relative flex max-w-full min-w-0 items-center gap-2 rounded-xl py-1 pl-1 text-left transition-colors hover:bg-foreground/8",
                  active ? "pr-7" : "pr-2",
                )}
              >
                <Avatar name={seller.name} className="size-7 text-xs" />
                <span className="min-w-0 truncate text-sm leading-5 font-medium">{seller.name}</span>
                {active && (
                  <Arrow
                    className="absolute top-1/2 right-2 size-4 -translate-y-1/2 text-foreground"
                    strokeWidth={2.25}
                  />
                )}
              </button>
            </div>
          )
        })}

        {sorted.map((row) => {
          // The picture opens the cheapest listing for this pack.
          const cheapestUrl = row.cheapestSellerId ? row.cells[row.cheapestSellerId]?.url : null
          return (
            <Fragment key={row.key}>
              <div className="sticky left-0 z-10 flex min-w-0 items-center gap-3 bg-surface py-2.5 pl-3 pr-2">
                {cheapestUrl ? (
                  <a
                    href={cheapestUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open the cheapest listing"
                    className="shrink-0 rounded-xl transition-opacity hover:opacity-80"
                  >
                    <Thumb src={row.imageUrl} gameId={gameId} className="size-11" />
                  </a>
                ) : (
                  <Thumb src={row.imageUrl} gameId={gameId} className="size-11" />
                )}
                <Quantity value={row.quantity} gameId={gameId} className="min-w-0 text-lg leading-7" />
              </div>

              {sellers.map((seller) => {
                const cell = row.cells[seller.sellerId]
                const cheapest = row.cheapestSellerId === seller.sellerId
                if (!cell) {
                  return (
                    <div
                      key={seller.sellerId}
                      className="flex items-center px-1.5 py-2.5 text-sm text-quiet"
                    >
                      <span className="px-2.5">Not sold</span>
                    </div>
                  )
                }
                const classes = cn(
                  "group/cell inline-flex max-w-full min-w-0 flex-col rounded-xl px-2.5 py-1.5 transition-colors",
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
                    <span className="tabular flex items-center gap-1 whitespace-nowrap text-lg leading-7 font-medium">
                      {formatEuro(cell.price)}
                      {cell.url && (
                        // Shows on hover: the cell opens this seller's Kaleoz listing.
                        <ArrowUpRight
                          className="size-3.5 opacity-0 transition-opacity group-hover/cell:opacity-70"
                          strokeWidth={2}
                          aria-hidden
                        />
                      )}
                    </span>
                    <PerUnit
                      pricePerUnit={cell.pricePerUnit}
                      gameId={gameId}
                      className={cn("text-sm leading-5", cheapest ? "opacity-80" : "text-muted-foreground")}
                    />
                  </>
                )
                return (
                  <div key={seller.sellerId} className="flex min-w-0 items-center gap-1 px-1.5 py-2.5">
                    {cell.url ? (
                      <a
                        href={cell.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${seller.name}'s listing`}
                        className={classes}
                      >
                        {content}
                      </a>
                    ) : (
                      <span className={classes}>{content}</span>
                    )}
                    {cell.oneTime && onOneTime && (
                      <OneTimeBadge onClick={() => onOneTime(cell.oneTime!)} />
                    )}
                  </div>
                )
              })}
            </Fragment>
          )
        })}
      </div>
    </Group>
  )
}
