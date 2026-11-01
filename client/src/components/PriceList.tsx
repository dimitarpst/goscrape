import type { ReactNode } from "react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Group } from "@/components/Group"
import { Row } from "@/components/Row"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"

export interface PriceRowData {
  key: string
  quantity: string
  detail?: ReactNode
  pricePerUnit: string
  price: string
  url?: string | null
  /** The single cheapest per unit in the list. Only it gets the accent. */
  best?: boolean
}

/** One row per pack: quantity on the left, price per unit and total on the right. Tap opens Kaleoz. */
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
      {rows.map((row) => (
        <Row
          key={row.key}
          leading={<CurrencyIcon gameId={gameId} size="md" />}
          label={
            <>
              {formatDiamonds(row.quantity)}{" "}
              <span className="text-sm text-muted-foreground">{currency.quantityPlural}</span>
            </>
          }
          detail={row.detail}
          value={
            <span className={row.best ? "text-primary" : undefined}>
              {formatPpd(row.pricePerUnit)}
            </span>
          }
          valueDetail={formatEuro(row.price)}
          href={row.url ?? undefined}
          trailing={row.url ? "external" : "none"}
        />
      ))}
    </Group>
  )
}
