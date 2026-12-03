import { useMemo, useState, type ReactNode } from "react"
import { ArrowUpRight } from "lucide-react"
import { Link } from "react-router-dom"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { OneTimeBadge, type OneTimeOffer } from "@/components/OneTime"
import { PaneToggle } from "@/components/Screen"
import { Skeleton } from "@/components/Skeleton"
import { SortHeader } from "@/components/SortHeader"
import { Thumb } from "@/components/Thumb"
import { Quantity } from "@/components/Units"
import { UnitSwitch } from "@/components/UnitSwitch"
import { formatDiamonds, formatEuro, parsePpd, parseQuantity } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { compareNumbers, compareStrings, nextSort, type SortState } from "@/lib/sort"
import { useValueFormat } from "@/lib/unitMode"
import { cn } from "@/lib/utils"

export interface PriceRowData {
  key: string
  quantity: string
  imageUrl?: string | null
  /** Who sells it. Shown with a letter avatar. */
  seller?: string
  /** The listing's own title, or any other small print. */
  detail?: string
  /** How this beats the next seller, e.g. "3.4% cheaper than Mooncell". */
  edge?: string
  /** What the other sellers charge for the same pack, cheapest first. A sellerId links to their page. */
  others?: { sellerId?: string; name: string; price: string }[]
  pricePerUnit: string
  /** What you pay at checkout, fee included. */
  price: string
  url?: string | null
  /** The single best value in the list. Only it gets the accent. */
  best?: boolean
  /** Works once per game account: gets a 1× tag. */
  oneTime?: OneTimeOffer
}

const COLS = {
  pack: "min-w-0 flex-1 lg:w-28 lg:flex-none",
  seller: "hidden min-w-0 flex-[1.4] lg:flex",
  others: "hidden min-w-0 flex-1 lg:flex",
  price: "shrink-0 text-right lg:w-44",
}

const PACK: SortState = { key: "pack", dir: "asc" }

function price(row: PriceRowData) {
  const parsed = Number.parseFloat(row.price)
  return Number.isNaN(parsed) ? null : parsed
}

/**
 * One row per pack. The pack size and the price you pay lead; the price per
 * unit is small print. On wide screens the row spreads into labelled columns,
 * and the labels sort the list.
 */
export function PriceList({
  rows,
  gameId,
  title,
  action,
  scroll,
  paneToggle,
  othersLoading,
  onOneTime,
  className,
}: {
  rows: PriceRowData[]
  gameId: string
  title?: ReactNode
  action?: ReactNode
  scroll?: boolean
  /** Put the side pane's handle in this card's title row. */
  paneToggle?: boolean
  /** The other sellers' prices are still on their way: hold their column with placeholders. */
  othersLoading?: boolean
  /** A 1× tag was tapped: ask whether that one-time offer is used. */
  onOneTime?: (offer: OneTimeOffer) => void
  className?: string
}) {
  const currency = getGameCurrencyLabels(gameId)
  const value = useValueFormat(gameId)
  const hasSellers = rows.some((row) => row.seller)
  const hasOthers = rows.some((row) => row.others !== undefined)
  // Hold the column while the market loads, so the table doesn't jump when it arrives.
  const showOthers = hasOthers || Boolean(othersLoading)
  const hasDetail = !hasSellers && rows.some((row) => row.detail)

  const [sort, setSort] = useState<SortState>(PACK)
  const sorted = useMemo(() => {
    const quantity = (row: PriceRowData) => parseQuantity(row.quantity)
    const byPack = (a: PriceRowData, b: PriceRowData) => compareNumbers("asc", quantity(a), quantity(b))
    return [...rows].sort((a, b) => {
      switch (sort.key) {
        case "seller":
          return compareStrings(sort.dir, a.seller, b.seller) || byPack(a, b)
        case "value":
          return compareNumbers(sort.dir, parsePpd(a.pricePerUnit), parsePpd(b.pricePerUnit)) || byPack(a, b)
        case "price":
          return compareNumbers(sort.dir, price(a), price(b)) || byPack(a, b)
        default:
          return compareNumbers(sort.dir, quantity(a), quantity(b))
      }
    })
  }, [rows, sort])

  const header = (key: string, label: string, align: "left" | "right" = "left") => {
    const dir = sort.key === key ? sort.dir : "asc"
    return (
      <SortHeader
        label={label}
        active={sort.key === key}
        // The value column sorts best first either way; its arrow follows the numbers shown.
        dir={key === "value" ? value.shownDir(dir) : dir}
        onClick={() => setSort(nextSort(sort, key))}
        align={align}
      />
    )
  }

  return (
    <Group
      title={title}
      leading={paneToggle ? <PaneToggle /> : undefined}
      action={
        <div className="flex items-center gap-1">
          {action}
          <UnitSwitch gameId={gameId} />
        </div>
      }
      scroll={scroll}
      className={className}
    >
      <div className="hidden items-center gap-4 px-3 pb-2 lg:flex">
        <span className="w-12 shrink-0" />
        <span className={COLS.pack}>{header("pack", "Pack")}</span>
        {hasSellers && <span className={COLS.seller}>{header("seller", "Cheapest at")}</span>}
        {hasDetail && (
          <span className={cn(COLS.others, "text-xs font-medium tracking-wide text-quiet uppercase")}>
            Listing
          </span>
        )}
        {showOthers && (
          <span className={cn(COLS.others, "text-xs font-medium tracking-wide text-quiet uppercase")}>
            Elsewhere
          </span>
        )}
        <span className={cn(COLS.price, "flex items-center justify-end gap-3")}>
          {header("value", value.header, "right")}
          {header("price", "You pay", "right")}
        </span>
        <span className="w-5 shrink-0" />
      </div>

      {sorted.map((row) => {
        const small = row.seller ?? row.detail
        return (
          <div
            key={row.key}
            className={cn(
              // concentric with Group: 28 − 12 (its p-5 less the body's -mx-2)
              "relative flex w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors duration-150 lg:gap-4 lg:py-3",
              row.url && "hover:bg-foreground/8",
            )}
          >
            {row.url && (
              // The whole row opens the Kaleoz listing, while links inside it
              // (the other sellers) stay clickable on top.
              <a
                href={row.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open the ${formatDiamonds(row.quantity)} ${currency.quantityPlural} listing on Kaleoz`}
                className="absolute inset-0 rounded-[16px]"
              />
            )}
            <Thumb src={row.imageUrl} gameId={gameId} className="lg:size-12" />

            <span className={COLS.pack}>
              <span className="flex min-w-0 items-center gap-2">
                <Quantity
                  value={row.quantity}
                  gameId={gameId}
                  className="max-w-full text-base leading-6 lg:text-lg lg:leading-7"
                />
                {row.oneTime && onOneTime && (
                  <OneTimeBadge onClick={() => onOneTime(row.oneTime!)} />
                )}
              </span>
              {small && (
                <span className="block truncate text-sm leading-5 text-muted-foreground lg:hidden">
                  {small}
                </span>
              )}
            </span>

            {hasSellers && (
              <span className={cn(COLS.seller, "items-center gap-3")}>
                {row.seller && (
                  <>
                    <Avatar name={row.seller} className="size-9" />
                    <span className="min-w-0">
                      <span className="block truncate text-base leading-6">{row.seller}</span>
                      {row.edge && (
                        <span className="block truncate text-sm leading-5 text-muted-foreground">
                          {row.edge}
                        </span>
                      )}
                    </span>
                  </>
                )}
              </span>
            )}

            {hasDetail && (
              <span className={cn(COLS.others, "truncate text-sm leading-5 text-muted-foreground")}>
                {row.detail}
              </span>
            )}

            {showOthers && (
              <span className={cn(COLS.others, "flex-col")}>
                {row.others === undefined ? (
                  othersLoading && (
                    <>
                      <Skeleton className="my-0.5 h-4 w-4/5" />
                      <Skeleton className="my-0.5 h-4 w-3/5" />
                    </>
                  )
                ) : row.others.length === 0 ? (
                  <span className="text-sm leading-5 text-quiet">No one else sells it</span>
                ) : (
                  row.others.slice(0, 2).map((other) => (
                    <span
                      key={other.name}
                      className="tabular flex justify-between gap-3 text-sm leading-5 text-muted-foreground"
                    >
                      {other.sellerId ? (
                        // Above the row's own link: opens that seller here, not the listing.
                        <Link
                          to={`/seller/${other.sellerId}?gameId=${gameId}`}
                          title={`Open ${other.name}'s prices`}
                          className="relative z-10 truncate rounded underline-offset-2 transition-colors hover:text-foreground hover:underline"
                        >
                          {other.name}
                        </Link>
                      ) : (
                        <span className="truncate">{other.name}</span>
                      )}
                      <span>{formatEuro(other.price)}</span>
                    </span>
                  ))
                )}
              </span>
            )}

            <span className={COLS.price}>
              <span className="tabular block text-base leading-6 font-medium lg:text-lg lg:leading-7">
                {formatEuro(row.price)}
              </span>
              <span
                className={cn(
                  "tabular block text-xs leading-4 lg:text-sm lg:leading-5",
                  row.best ? "text-primary" : "text-muted-foreground",
                )}
              >
                {value.format(row.pricePerUnit)} {value.unit}
              </span>
            </span>

            {row.url ? (
              <ArrowUpRight className="size-5 shrink-0 text-quiet" strokeWidth={1.75} />
            ) : (
              <span className="hidden w-5 shrink-0 lg:block" />
            )}
          </div>
        )
      })}
    </Group>
  )
}
