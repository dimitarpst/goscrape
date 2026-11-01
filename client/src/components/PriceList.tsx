import { useMemo, useState, type ReactNode } from "react"
import { ArrowUpRight } from "lucide-react"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { SortHeader } from "@/components/SortHeader"
import { Thumb } from "@/components/Thumb"
import { formatDiamonds, formatEuro, formatPpd, parsePpd, parseQuantity } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { compareNumbers, compareStrings, nextSort, type SortState } from "@/lib/sort"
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
  /** What the other sellers charge for the same pack, cheapest first. */
  others?: { name: string; price: string }[]
  pricePerUnit: string
  /** What you pay at checkout, fee included. */
  price: string
  url?: string | null
  /** The single best value in the list. Only it gets the accent. */
  best?: boolean
}

const COLS = {
  pack: "min-w-0 flex-1 lg:w-44 lg:flex-none",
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
  className,
}: {
  rows: PriceRowData[]
  gameId: string
  title?: ReactNode
  action?: ReactNode
  scroll?: boolean
  className?: string
}) {
  const currency = getGameCurrencyLabels(gameId)
  const unit = currency.perUnitLabel.toLowerCase()
  const hasSellers = rows.some((row) => row.seller)
  const hasOthers = rows.some((row) => row.others !== undefined)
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

  const header = (key: string, label: string, align: "left" | "right" = "left") => (
    <SortHeader
      label={label}
      active={sort.key === key}
      dir={sort.key === key ? sort.dir : "asc"}
      onClick={() => setSort(nextSort(sort, key))}
      align={align}
    />
  )

  return (
    <Group title={title} action={action} scroll={scroll} className={className}>
      <div className="hidden items-center gap-4 px-3 pb-2 lg:flex">
        <span className="w-12 shrink-0" />
        <span className={COLS.pack}>{header("pack", "Pack")}</span>
        {hasSellers && <span className={COLS.seller}>{header("seller", "Cheapest at")}</span>}
        {hasDetail && (
          <span className={cn(COLS.others, "text-xs font-medium tracking-wide text-quiet uppercase")}>
            Listing
          </span>
        )}
        {hasOthers && (
          <span className={cn(COLS.others, "text-xs font-medium tracking-wide text-quiet uppercase")}>
            Elsewhere
          </span>
        )}
        <span className={cn(COLS.price, "flex items-center justify-end gap-3")}>
          {header("value", currency.perUnitLabel, "right")}
          {header("price", "You pay", "right")}
        </span>
        <span className="w-5 shrink-0" />
      </div>

      {sorted.map((row) => {
        const small = row.seller ?? row.detail
        const Tag = row.url ? "a" : "div"
        return (
          <Tag
            key={row.key}
            {...(row.url ? { href: row.url, target: "_blank", rel: "noopener noreferrer" } : {})}
            className={cn(
              "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-150 lg:gap-4 lg:py-3",
              row.url && "hover:bg-foreground/8",
            )}
          >
            <Thumb src={row.imageUrl} gameId={gameId} className="lg:size-12" />

            <span className={COLS.pack}>
              <span className="block truncate text-base leading-6 lg:text-lg lg:leading-7">
                <span className="font-medium">{formatDiamonds(row.quantity)}</span>{" "}
                <span className="text-sm text-muted-foreground">{currency.quantityPlural}</span>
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

            {hasOthers && (
              <span className={cn(COLS.others, "flex-col")}>
                {(row.others ?? []).slice(0, 2).map((other) => (
                  <span
                    key={other.name}
                    className="tabular flex justify-between gap-3 text-sm leading-5 text-muted-foreground"
                  >
                    <span className="truncate">{other.name}</span>
                    <span>{formatEuro(other.price)}</span>
                  </span>
                ))}
                {(row.others ?? []).length === 0 && (
                  <span className="text-sm leading-5 text-quiet">No one else sells it</span>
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
                {formatPpd(row.pricePerUnit)} {unit}
              </span>
            </span>

            {row.url ? (
              <ArrowUpRight className="size-5 shrink-0 text-quiet" strokeWidth={1.75} />
            ) : (
              <span className="hidden w-5 shrink-0 lg:block" />
            )}
          </Tag>
        )
      })}
    </Group>
  )
}
