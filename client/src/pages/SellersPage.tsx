import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Group } from "@/components/Group"
import { Hero } from "@/components/Hero"
import { InlineAdd } from "@/components/InlineAdd"
import { Screen } from "@/components/Screen"
import { ScreenTopBar } from "@/components/ScreenTopBar"
import { SellerTiles, type SellerTileData } from "@/components/SellerTiles"
import { TilesSkeleton } from "@/components/Skeleton"
import { useSellers } from "@/hooks/useSellers"
import { fetchCrossCompare } from "@/lib/api"
import { formatRelative } from "@/lib/datetime"
import { formatDiamonds, formatEuro } from "@/lib/format"
import { useValueFormat } from "@/lib/unitMode"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { sellerStandings } from "@/lib/market"
import { parseSellerId } from "@/lib/sellers"
import { DEFAULT_GAME_ID, type CrossSellerResponse } from "@/types"

export function SellersPage() {
  const navigate = useNavigate()
  const { sellers, loading, error, addSeller } = useSellers()
  const [market, setMarket] = useState<CrossSellerResponse | null | undefined>(undefined)

  useEffect(() => {
    let ignore = false
    fetchCrossCompare({ gameId: DEFAULT_GAME_ID })
      .then((data) => !ignore && setMarket(data))
      .catch(() => !ignore && setMarket(null))
    return () => {
      ignore = true
    }
  }, [sellers.length])

  const bestId = market?.summary.bestOverall?.sellerId ?? null
  const currency = getGameCurrencyLabels(DEFAULT_GAME_ID)
  const value = useValueFormat(DEFAULT_GAME_ID)

  const tiles = useMemo<SellerTileData[]>(() => {
    const standings = market ? sellerStandings(market) : []
    return sellers.map((seller) => {
      const standing = standings.find((entry) => entry.sellerId === seller.sellerId)
      return {
        sellerId: seller.sellerId,
        name: seller.name,
        value: standing?.best
          ? `${value.format(standing.best.pricePerUnit)} ${value.unitLong}`
          : "Not scraped yet",
        note: standing?.best
          ? `${formatDiamonds(standing.best.quantity)} ${currency.quantityPlural} for ${formatEuro(standing.best.price)}`
          : "Open to scrape",
        meta: standing
          ? `${standing.itemCount} listings · ${formatRelative(standing.createdAt, standing.snapshotLabel)}`
          : undefined,
        to: `/seller/${seller.sellerId}`,
        highlight: seller.sellerId === bestId,
      }
    })
  }, [bestId, currency.quantityPlural, market, sellers, value])

  const count = sellers.length
  const firstLoad = loading || market === undefined

  return (
    <Screen
      aside={
        <>
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back="/" title="Sellers" />
          </div>
          <Hero
            className="mt-10 lg:my-auto"
            gameId={DEFAULT_GAME_ID}
            title={`${count} ${count === 1 ? "seller" : "sellers"}`}
            line={
              count === 0 && !loading
                ? "Paste a Kaleoz store link to follow a seller."
                : "Kaleoz stores you keep an eye on."
            }
            loading={loading}
          />
        </>
      }
    >
      <Group title="Your sellers" className="mt-8 lg:mt-0">
        {firstLoad ? (
          <TilesSkeleton count={Math.max(count, 2)} />
        ) : (
          <SellerTiles
            tiles={tiles}
            className="px-1"
            trailing={
              <div className="flex items-center justify-center py-4">
                <InlineAdd
                  label="Add seller"
                  placeholder="Kaleoz store link or seller ID"
                  validate={(value) => parseSellerId(value) !== null}
                  onSubmit={async (value) => {
                    const seller = await addSeller(value)
                    navigate(`/seller/${seller.sellerId}`)
                  }}
                />
              </div>
            }
          />
        )}
      </Group>
      {error && <p className="mt-4 px-4 text-sm text-error">{error}</p>}
    </Screen>
  )
}
