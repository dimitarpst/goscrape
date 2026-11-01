import type { ReactNode } from "react"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { Row } from "@/components/Row"
import { Thumb } from "@/components/Thumb"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"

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
  pricePerUnit: string
  price: string
  url?: string | null
  /** The single cheapest per unit in the list. Only it gets the accent. */
  best?: boolean
}

/** One row per pack: artwork and quantity on the left, price per unit and total on the right. Tap opens Kaleoz. */
export function PriceList({
  rows,
  gameId,
  title,
  action,
}: {
  rows: PriceRowData[]
  gameId: string
  title?: ReactNode
  action?: ReactNode
}) {
  const currency = getGameCurrencyLabels(gameId)
  return (
    <Group title={title} action={action}>
      {rows.map((row) => {
        const shortEdge = row.edge?.split(" than ")[0]
        const small = [row.seller, shortEdge ?? row.detail].filter(Boolean).join(" · ")
        return (
          <Row
            key={row.key}
            leading={<Thumb src={row.imageUrl} gameId={gameId} />}
            label={
              <>
                <span className="font-medium">{formatDiamonds(row.quantity)}</span>{" "}
                <span className="text-sm text-muted-foreground">{currency.quantityPlural}</span>
              </>
            }
            detail={small || undefined}
            middle={
              row.seller ? (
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
              ) : row.detail ? (
                <span className="truncate text-sm text-muted-foreground">{row.detail}</span>
              ) : undefined
            }
            value={
              <span className={row.best ? "text-primary" : undefined}>
                {formatPpd(row.pricePerUnit)}
              </span>
            }
            valueDetail={formatEuro(row.price)}
            href={row.url ?? undefined}
            trailing={row.url ? "external" : "none"}
          />
        )
      })}
    </Group>
  )
}
