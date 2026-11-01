import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Pills } from "@/components/Pills"
import { PriceList, type PriceRowData } from "@/components/PriceList"
import { Spinner } from "@/components/Spinner"
import { Wordmark } from "@/components/Wordmark"
import { Button } from "@/components/ui/button"
import { useRegisterPageContext } from "@/context/ChatContext"
import { useBatchScraper } from "@/hooks/useBatchScraper"
import { useSellers } from "@/hooks/useSellers"
import { fetchCrossCompare } from "@/lib/api"
import { formatRelative, snapshotSortTime } from "@/lib/datetime"
import { formatDiamonds, formatEuro, formatPpd, parseQuantity } from "@/lib/format"
import {
  PGR_GAME_ID,
  getGameCurrencyLabels,
  isMobileLegendsGame,
  resolveGameName,
} from "@/lib/gameConfig"
import {
  DEFAULT_GAME_ID,
  ML_DEFAULT_MAX_DIAMONDS,
  ML_EXPANDED_MAX_DIAMONDS,
  type CrossSellerResponse,
} from "@/types"

const GAMES = [
  { id: DEFAULT_GAME_ID, label: "Mobile Legends" },
  { id: PGR_GAME_ID, label: "PGR" },
]

interface MarketResult {
  key: string
  data: CrossSellerResponse | null
  error: string | null
}

/** Home answers one question: who is cheapest right now. */
export function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const gameId = searchParams.get("gameId") ?? DEFAULT_GAME_ID
  const { sellers, loading: sellersLoading } = useSellers()

  // "Show larger packs" is remembered per game and forgotten on a switch.
  const [largeFor, setLargeFor] = useState<string | null>(null)
  const showLarge = largeFor === gameId
  const isMl = isMobileLegendsGame(gameId)
  const maxDiamonds = showLarge ? ML_EXPANDED_MAX_DIAMONDS : ML_DEFAULT_MAX_DIAMONDS

  const [result, setResult] = useState<MarketResult | null>(null)
  const gameName = resolveGameName(gameId, result?.data?.gameName)
  const currency = getGameCurrencyLabels(gameId)
  const batch = useBatchScraper(gameId, gameName)
  const scraping = batch.isRunning || batch.isPaused

  // Changes once per finished scrape, so the market reloads afterwards.
  const refreshKey = batch.isComplete ? batch.runId : 0
  const key = `${gameId}:${maxDiamonds}:${refreshKey}`

  useEffect(() => {
    let ignore = false
    fetchCrossCompare({ gameId, maxDiamonds })
      .then((data) => {
        if (!ignore) setResult({ key, data, error: null })
      })
      .catch((err: Error) => {
        if (!ignore) setResult({ key, data: null, error: err.message })
      })
    return () => {
      ignore = true
    }
  }, [gameId, key, maxDiamonds])

  const loading = result?.key !== key
  const data = result?.data ?? null
  const error = result?.key === key ? result.error : null

  useRegisterPageContext({
    page: "market",
    gameId,
    gameName,
    selectedSellerIds: sellers.map((seller) => seller.sellerId),
    selectedSellerNames: sellers.map((seller) => seller.name),
  })

  const setGame = (id: string) => {
    const params = new URLSearchParams(searchParams)
    params.set("gameId", id)
    setSearchParams(params, { replace: true })
  }

  const best = data?.summary.bestOverall ?? null

  const rows = useMemo<PriceRowData[]>(() => {
    if (!data) return []
    const names = Object.fromEntries(
      data.sellers.map((seller) => [seller.sellerId, seller.sellerName]),
    )
    return data.rows
      .flatMap((row) => {
        const sellerId =
          row.bestSellerId ??
          Object.keys(row.bySeller).find((id) => row.bySeller[id]) ??
          null
        const listing = sellerId ? row.bySeller[sellerId] : null
        if (!sellerId || !listing) return []
        return [
          {
            key: row.matchKey,
            quantity: row.quantity,
            detail: names[sellerId] ?? sellerId,
            pricePerUnit: listing.pricePerUnit,
            price: listing.price,
            url: listing.listingUrl,
            best: best?.matchKey === row.matchKey && best.sellerId === sellerId,
          },
        ]
      })
      .sort((a, b) => parseQuantity(a.quantity) - parseQuantity(b.quantity))
  }, [best, data])

  const updated = useMemo(() => {
    if (!data || data.sellers.length === 0) return null
    const newest = [...data.sellers].sort(
      (a, b) =>
        snapshotSortTime(b.createdAt, b.snapshotLabel) -
        snapshotSortTime(a.createdAt, a.snapshotLabel),
    )[0]
    return formatRelative(newest.createdAt, newest.snapshotLabel)
  }, [data])

  let headline: ReactNode
  let line: ReactNode = null
  if (scraping) {
    headline = (
      <>
        <Spinner />
        {batch.isPaused ? "Paused" : `Scraping ${batch.currentSellerName}…`}
      </>
    )
    line =
      batch.sellerCount > 0
        ? `Seller ${batch.currentSellerIndex + 1} of ${batch.sellerCount} · page ${Math.min(batch.currentPage, batch.currentSellerTotalPages)} of ${batch.currentSellerTotalPages}`
        : "Getting ready…"
  } else if (loading && !data) {
    headline = "Loading…"
  } else if (error) {
    headline = "Can't reach goscrape"
    line = error
  } else if (!sellersLoading && sellers.length === 0) {
    headline = "No sellers yet"
    line = "Add a seller to start comparing prices."
  } else if (!best) {
    headline = "No prices yet"
    line = `Scrape your sellers to see ${gameName} prices.`
  } else {
    headline = `${best.sellerName} is cheapest`
    line = `${formatPpd(best.pricePerUnit)} ${currency.perUnitLabel.toLowerCase()} · ${formatDiamonds(best.quantity)} for ${formatEuro(best.price)}`
  }

  const scrapeAll = () => {
    void batch.start(
      sellers.map((seller) => ({ sellerId: seller.sellerId, sellerName: seller.name })),
    )
  }

  return (
    <div className="flex min-h-svh flex-col pt-8 pb-8">
      <div className="flex justify-center">
        <Wordmark />
      </div>

      <Pills className="mt-7 justify-center" options={GAMES} value={gameId} onChange={setGame} />

      <div className="mt-9 space-y-1.5 text-center">
        <p className="flex items-center justify-center gap-2.5 text-2xl leading-8 font-medium">
          {headline}
        </p>
        {line && <p className="text-sm leading-5 text-muted-foreground">{line}</p>}
        {!scraping && updated && (
          <p className="pt-1 text-xs leading-4 text-quiet">Updated {updated}</p>
        )}
      </div>

      <div className="mt-7">
        {scraping ? (
          <Button variant="outline" size="lg" className="w-full" onClick={batch.stop}>
            Stop
          </Button>
        ) : !sellersLoading && sellers.length === 0 ? (
          <Button size="lg" className="w-full" render={<Link to="/sellers" />}>
            Add a seller
          </Button>
        ) : (
          <Button
            size="lg"
            className="w-full"
            onClick={scrapeAll}
            disabled={sellersLoading || (loading && !data)}
          >
            Scrape now
          </Button>
        )}
      </div>

      {rows.length > 0 && (
        <div className="mt-8">
          <PriceList rows={rows} gameId={gameId} title="Cheapest by pack" />
        </div>
      )}

      {isMl && rows.length > 0 && (
        <div className="mt-2 flex justify-center">
          <Button
            variant="quiet"
            size="sm"
            onClick={() => setLargeFor(showLarge ? null : gameId)}
          >
            {showLarge ? "Smaller packs only" : "Show larger packs"}
          </Button>
        </div>
      )}

      <div className="mt-auto flex justify-center gap-2 pt-8">
        <Button variant="text" size="sm" render={<Link to="/sellers" />}>
          Sellers
        </Button>
        <Button variant="text" size="sm" render={<Link to="/ask" />}>
          Ask
        </Button>
      </div>
    </div>
  )
}
