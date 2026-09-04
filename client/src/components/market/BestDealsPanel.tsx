import { Crown, Sparkles } from "lucide-react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { OpenListingButton } from "@/components/OpenListingButton"
import { Badge } from "@/components/ui/badge"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import type { MarketDeal } from "@/lib/marketDeals"

interface BestDealsPanelProps {
  deals: MarketDeal[]
  gameId: string
  limit?: number
}

export function BestDealsPanel({
  deals,
  gameId,
  limit = 12,
}: BestDealsPanelProps) {
  const currency = getGameCurrencyLabels(gameId)
  const topDeals = deals.slice(0, limit)

  if (topDeals.length === 0) return null

  return (
    <section className="overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-card/80 to-card/60">
      <div className="border-b border-emerald-500/15 px-5 py-4">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-emerald-400" />
          <h2 className="font-display text-lg font-bold tracking-tight">
            Best €/diamond across the market
          </h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Every listing from selected sellers, including exclusive pack sizes
          only one seller carries.
        </p>
      </div>

      <div className="divide-y divide-border/50">
        {topDeals.map((deal, index) => (
          <div
            key={`${deal.sellerId}-${deal.matchKey}`}
            className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 font-mono text-xs font-bold text-emerald-400">
                {index + 1}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{deal.sellerName}</span>
                  {index === 0 && (
                    <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                      <Crown data-icon="inline-start" />
                      Best overall
                    </Badge>
                  )}
                  {deal.exclusive && (
                    <Badge variant="secondary">Exclusive pack</Badge>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <CurrencyIcon gameId={gameId} size="xs" />
                  <span className="font-medium text-foreground">
                    {formatDiamonds(deal.quantity)} {currency.quantityLabel}
                  </span>
                  <span>·</span>
                  <span>{formatEuro(deal.price)} total</span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3 sm:pl-0 pl-10">
              <div className="text-right">
                <p className="font-display text-xl font-bold text-emerald-400">
                  {formatPpd(deal.pricePerUnit)}
                </p>
                <p className="text-xs text-muted-foreground">per unit</p>
              </div>
              <OpenListingButton
                url={deal.listingUrl}
                size="xs"
                label="Open"
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
