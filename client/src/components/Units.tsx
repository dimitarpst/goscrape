import { CurrencyIcon } from "@/components/CurrencyIcon"
import { formatDiamonds } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { useValueFormat } from "@/lib/unitMode"
import { cn } from "@/lib/utils"

/**
 * A pack size for tight table columns: the number and the currency's own
 * icon instead of the word. The word stays for screen readers and on hover.
 * Roomier places (hero, tiles) keep writing it out.
 */
export function Quantity({
  value,
  gameId,
  className,
}: {
  value: string
  gameId: string
  className?: string
}) {
  const currency = getGameCurrencyLabels(gameId)
  // A listing whose size couldn't be read (e.g. a bundle) shows as it is, without the icon.
  if (Number.isNaN(Number.parseInt(value, 10))) {
    return <span className={cn("text-muted-foreground", className)}>{value}</span>
  }
  return (
    <span
      className={cn("relative inline-flex items-center gap-1.5", className)}
      title={`${formatDiamonds(value)} ${currency.quantityPlural}`}
    >
      <span className="tabular font-medium">{formatDiamonds(value)}</span>
      <CurrencyIcon gameId={gameId} size="sm" />
      <span className="sr-only">{currency.quantityPlural}</span>
    </span>
  )
}

/**
 * The value figure in its compact form: "€0.0326 / ◆" or "30.6 ◆ / €",
 * following the € per diamond ⇄ diamonds per € switch.
 */
export function PerUnit({
  pricePerUnit,
  gameId,
  className,
}: {
  pricePerUnit: string
  gameId: string
  className?: string
}) {
  const value = useValueFormat(gameId)
  return (
    <span
      className={cn("tabular relative inline-flex items-center gap-0.5 whitespace-nowrap", className)}
      title={`${value.format(pricePerUnit)} ${value.unitLong}`}
    >
      {value.format(pricePerUnit)}
      {value.flipped ? (
        <>
          <CurrencyIcon gameId={gameId} size="xs" className="ml-0.5" />/€
        </>
      ) : (
        <>
          /<CurrencyIcon gameId={gameId} size="xs" />
        </>
      )}
      <span className="sr-only"> {value.unitLong}</span>
    </span>
  )
}
