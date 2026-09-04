import { CircleDollarSign, Crown, ExternalLink, Wallet } from "lucide-react"
import { Link } from "react-router-dom"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { OpenListingButton } from "@/components/OpenListingButton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import type { CrossSellerRow, CrossSellerSellerMeta } from "@/types"

interface CrossSellerCardProps {
  row: CrossSellerRow
  sellers: CrossSellerSellerMeta[]
  gameId: string
}

export function CrossSellerCard({ row, sellers, gameId }: CrossSellerCardProps) {
  const currency = getGameCurrencyLabels(gameId)
  const hasArt = Boolean(row.imageUrl)

  return (
    <article
      className={`relative overflow-hidden rounded-3xl border border-border/70 ${
        hasArt ? "" : "bg-card/70"
      }`}
    >
      {hasArt && (
        <>
          <img
            src={row.imageUrl!}
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl"
          />
          <div className="absolute inset-0 bg-black/75" />
        </>
      )}

      <div className="relative z-10 flex flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <CurrencyIcon gameId={gameId} size="lg" />
              <span className="font-display text-3xl font-bold tracking-tight">
                {formatDiamonds(row.quantity)}
              </span>
              <span className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                {currency.quantityLabel}
              </span>
            </div>
            {row.sellerCount >= 2 && row.spreadPct !== "N/A" && (
              <p className="mt-2 text-sm text-muted-foreground">
                Up to{" "}
                <span className="font-semibold text-emerald-400">
                  {row.spreadPct}%
                </span>{" "}
                spread · save{" "}
                <span className="font-semibold text-emerald-400">
                  {formatPpd(row.savingsPerUnit)}
                </span>
                /unit
              </p>
            )}
          </div>
          {row.sellerCount >= 2 ? (
            <Badge className="shrink-0 border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              {row.sellerCount} sellers
            </Badge>
          ) : (
            <Badge variant="secondary" className="shrink-0">
              Exclusive pack
            </Badge>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {sellers.map((seller) => {
            const listing = row.bySeller[seller.sellerId]
            const isBest = row.bestSellerId === seller.sellerId
            const isWorst =
              row.worstSellerId === seller.sellerId &&
              row.sellerCount >= 2 &&
              row.bestSellerId !== row.worstSellerId

            if (!listing) {
              return (
                <div
                  key={seller.sellerId}
                  className="rounded-2xl border border-dashed border-border/50 bg-muted/10 px-4 py-5 text-center text-sm text-muted-foreground"
                >
                  <p className="font-medium text-foreground/70">{seller.sellerName}</p>
                  <p className="mt-1">No matching listing</p>
                </div>
              )
            }

            return (
              <div
                key={seller.sellerId}
                className={`rounded-2xl border px-4 py-4 ${
                  isBest
                    ? "border-emerald-500/50 bg-emerald-500/10 ring-1 ring-emerald-500/25"
                    : isWorst
                      ? "border-destructive/30 bg-destructive/5"
                      : hasArt
                        ? "border-white/10 bg-black/35 backdrop-blur-sm"
                        : "border-border/60 bg-muted/25"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{seller.sellerName}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {listing.itemName}
                    </p>
                  </div>
                  {isBest && (
                    <Crown className="size-4 shrink-0 text-emerald-400" />
                  )}
                </div>

                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <CircleDollarSign className="size-3.5 text-primary/80" />
                    <span
                      className={`font-display text-xl font-bold ${
                        isBest ? "text-emerald-400" : "text-primary"
                      }`}
                    >
                      {formatPpd(listing.pricePerUnit)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Wallet className="size-3.5" />
                    <span>{formatEuro(listing.price)}</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-2">
                  <OpenListingButton
                    url={listing.listingUrl}
                    size="xs"
                    className="w-full"
                  />
                  <Button
                    variant="ghost"
                    size="xs"
                    className="w-full"
                    render={
                      <Link
                        to={`/seller/${seller.sellerId}?gameId=${gameId}&snapshot=${listing.snapshotId}`}
                      />
                    }
                  >
                    <ExternalLink data-icon="inline-start" />
                    View in app
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </article>
  )
}
