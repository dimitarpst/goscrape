import type { ReactNode } from "react"
import { ArrowUpRight } from "lucide-react"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { Thumb } from "@/components/Thumb"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { cn } from "@/lib/utils"

export interface PriceRowData {
  key: string
  quantity: string
  imageUrl?: string | null
  /** Who sells it. Shown with a letter avatar. */
  seller?: string
  /** The listing's own title, or any other small print. */
  detail?: string
  /** How this beats the next seller, e.g. "3.4% less than Mooncell". */
  edge?: string
  /** What the other sellers charge for the same pack, cheapest first. */
  others?: { name: string; pricePerUnit: string }[]
  pricePerUnit: string
  price: string
  url?: string | null
  /** The single cheapest per unit in the list. Only it gets the accent. */
  best?: boolean
}

/**
 * One row per pack. On a phone: artwork, quantity and a line of small print,
 * price per unit and total on the right. On wide screens the row spreads into
 * columns: quantity, seller, what the others charge, price.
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
  const hasSellers = rows.some((row) => row.seller)
  const hasOthers = rows.some((row) => row.others && row.others.length > 0)

  return (
    <Group title={title} action={action} scroll={scroll} className={className}>
      {rows.map((row) => {
        const shortEdge = row.edge?.split(" than ")[0]
        const small = [row.seller, shortEdge ?? row.detail].filter(Boolean).join(" · ")
        const Tag = row.url ? "a" : "div"
        return (
          <Tag
            key={row.key}
            {...(row.url ? { href: row.url, target: "_blank", rel: "noopener noreferrer" } : {})}
            className={cn(
              "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-150 lg:gap-4",
              row.url && "hover:bg-foreground/8",
            )}
          >
            <Thumb src={row.imageUrl} gameId={gameId} />

            <span className="min-w-0 flex-1 lg:w-36 lg:flex-none">
              <span className="block truncate text-base leading-6">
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
              <span className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">
                {row.seller && (
                  <>
                    <Avatar name={row.seller} />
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

            {!hasSellers && row.detail && (
              <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground lg:block">
                {row.detail}
              </span>
            )}

            {hasOthers && (
              <span className="hidden min-w-0 flex-1 flex-col lg:flex">
                {(row.others ?? []).slice(0, 2).map((other) => (
                  <span
                    key={other.name}
                    className="tabular flex justify-between gap-3 text-sm leading-5 text-muted-foreground"
                  >
                    <span className="truncate">{other.name}</span>
                    <span>{formatPpd(other.pricePerUnit)}</span>
                  </span>
                ))}
                {(row.others ?? []).length === 0 && (
                  <span className="text-sm leading-5 text-quiet">No one else has this pack</span>
                )}
              </span>
            )}

            <span className="shrink-0 text-right">
              <span
                className={cn(
                  "tabular block text-base leading-6 font-medium",
                  row.best && "text-primary",
                )}
              >
                {formatPpd(row.pricePerUnit)}
              </span>
              <span className="tabular block text-sm leading-5 text-muted-foreground">
                {formatEuro(row.price)}
              </span>
            </span>

            {row.url && <ArrowUpRight className="size-5 shrink-0 text-quiet" strokeWidth={1.75} />}
          </Tag>
        )
      })}
    </Group>
  )
}
