import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { Hero, type HeroChip } from "@/components/Hero"
import { MarkUsedDialog, UsedOffersDialog, type OneTimeOffer } from "@/components/OneTime"
import { Pills } from "@/components/Pills"
import { PriceList, type PriceRowData } from "@/components/PriceList"
import { PriceMatrix, type MatrixRow } from "@/components/PriceMatrix"
import { Screen } from "@/components/Screen"
import { SellerTiles, type SellerTileData } from "@/components/SellerTiles"
import { ListSkeleton, TilesSkeleton } from "@/components/Skeleton"
import { Wordmark } from "@/components/Wordmark"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/context/AccessContext"
import { useRegisterPageContext } from "@/context/ChatContext"
import { useScrapeJob } from "@/hooks/useScrapeJob"
import { ScrapeProgress } from "@/components/ScrapeProgress"
import { SellerPickDialog } from "@/components/SellerPickDialog"
import { useSellers } from "@/hooks/useSellers"
import { useUsedOffers } from "@/hooks/useUsedOffers"
import { fetchCrossCompare } from "@/lib/api"
import { formatRelative, snapshotSortTime } from "@/lib/datetime"
import { formatDiamonds, formatEuro, parsePpd, parseQuantity } from "@/lib/format"
import { useValueFormat } from "@/lib/unitMode"
import {
  PGR_GAME_ID,
  getGameCurrencyLabels,
  isMobileLegendsGame,
  resolveGameName,
} from "@/lib/gameConfig"
import { sellerStandings } from "@/lib/market"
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

const GAME_KEY = "goscrape_game"
const SELLERS_OPEN_KEY = "goscrape_sellers_open"

function rememberedSellersOpen() {
  try {
    return localStorage.getItem(SELLERS_OPEN_KEY) !== "0"
  } catch {
    return true
  }
}

function rememberedGame() {
  try {
    const stored = localStorage.getItem(GAME_KEY)
    return stored && GAMES.some((game) => game.id === stored) ? stored : null
  } catch {
    return null
  }
}

function FooterLinks({ className }: { className?: string }) {
  const { signOut } = useAccess()
  return (
    <div className={className}>
      <Button variant="text" size="sm" render={<Link to="/sellers" />}>
        Sellers
      </Button>
      <Button variant="text" size="sm" render={<Link to="/ask" />}>
        Ask
      </Button>
      <Button variant="quiet" size="sm" onClick={() => void signOut()}>
        Sign out
      </Button>
    </div>
  )
}

/** Home answers one question: who is cheapest right now. */
export function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const chosenGame = searchParams.get("gameId") ?? rememberedGame()
  // The first visit asks which game before showing anything; the answer is remembered.
  const asking = chosenGame === null
  const gameId = chosenGame ?? DEFAULT_GAME_ID
  const { sellers, loading: sellersLoading, refreshSellers } = useSellers()

  // "Show larger packs" is remembered per game and forgotten on a switch.
  const [largeFor, setLargeFor] = useState<string | null>(null)
  const showLarge = largeFor === gameId
  const isMl = isMobileLegendsGame(gameId)
  const maxDiamonds = showLarge ? ML_EXPANDED_MAX_DIAMONDS : ML_DEFAULT_MAX_DIAMONDS

  const [result, setResult] = useState<MarketResult | null>(null)
  // The sellers card folds away to give the price grid the room; the choice sticks.
  const [sellersOpen, setSellersOpen] = useState(rememberedSellersOpen)
  const toggleSellers = () => {
    const next = !sellersOpen
    setSellersOpen(next)
    try {
      localStorage.setItem(SELLERS_OPEN_KEY, next ? "1" : "0")
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
  }
  const gameName = resolveGameName(gameId, result?.data?.gameName)
  const currency = getGameCurrencyLabels(gameId)
  const value = useValueFormat(gameId)
  // Scrapes run on the server; this follows one started here, in another tab or by an AI.
  const scrape = useScrapeJob(gameId)
  const scraping = scrape.active
  const [picking, setPicking] = useState(false)

  // One-time offers this person has used are left out by the server; marking one reloads the market.
  const used = useUsedOffers(gameId)
  const [marking, setMarking] = useState<OneTimeOffer | null>(null)
  const [usedOpen, setUsedOpen] = useState(false)

  // Changes once per finished scrape, so the market reloads afterwards.
  const refreshKey = scrape.finishedId
  const key = `${gameId}:${maxDiamonds}:${refreshKey}:${used.version}`

  // A scrape may have found and followed new sellers.
  useEffect(() => {
    if (!refreshKey) return
    refreshSellers().catch(() => {
      // The list from before the scrape still works.
    })
  }, [refreshKey, refreshSellers])

  useEffect(() => {
    if (asking) return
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
  }, [asking, gameId, key, maxDiamonds])

  const loading = result?.key !== key
  const data = result?.data ?? null
  const error = result?.key === key ? result.error : null
  const firstLoad = !asking && loading && !data

  useRegisterPageContext({
    page: "market",
    gameId,
    gameName,
    selectedSellerIds: sellers.map((seller) => seller.sellerId),
    selectedSellerNames: sellers.map((seller) => seller.name),
  })

  const setGame = (id: string) => {
    try {
      localStorage.setItem(GAME_KEY, id)
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
    const params = new URLSearchParams(searchParams)
    params.set("gameId", id)
    setSearchParams(params, { replace: true })
  }

  const best = data?.summary.bestOverall ?? null
  const bestKey = best ? `${best.sellerId}:${best.matchKey}` : null
  const bestSellerId = best?.sellerId ?? null

  const rows: PriceRowData[] = (() => {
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
        const spread = Number.parseFloat(row.spreadPct)
        const runnerUp =
          row.sellerCount >= 2 && row.worstSellerId && row.worstSellerId !== sellerId
            ? names[row.worstSellerId]
            : null
        const edge =
          runnerUp && Number.isFinite(spread) && spread > 0
            ? `${spread.toFixed(1)}% cheaper than ${runnerUp}`
            : row.sellerCount === 1 && data.sellers.length > 1
              ? "Only seller with this pack"
              : undefined
        const others = Object.entries(row.bySeller)
          .filter(([id, other]) => id !== sellerId && other)
          .map(([id, other]) => ({
            name: names[id] ?? id,
            price: other!.price,
            pricePerUnit: other!.pricePerUnit,
          }))
          .sort((a, b) => parsePpd(a.pricePerUnit) - parsePpd(b.pricePerUnit))
        return [
          {
            key: row.matchKey,
            quantity: row.quantity,
            imageUrl: listing.imageUrl ?? row.imageUrl,
            seller: names[sellerId] ?? sellerId,
            edge,
            others: data.sellers.length > 1 ? others : undefined,
            pricePerUnit: listing.pricePerUnit,
            price: listing.price,
            url: listing.listingUrl,
            best: bestKey === `${sellerId}:${row.matchKey}`,
            oneTime: listing.oneTimeTier
              ? { tier: listing.oneTimeTier, itemName: listing.itemName, sellerName: names[sellerId] ?? sellerId }
              : undefined,
          },
        ]
      })
      .sort((a, b) => parseQuantity(a.quantity) - parseQuantity(b.quantity))
  })()

  const matrix: MatrixRow[] = (() => {
    if (!data) return []
    return [...data.rows]
      .sort((a, b) => parseQuantity(a.quantity) - parseQuantity(b.quantity))
      .map((row) => ({
        key: row.matchKey,
        quantity: row.quantity,
        imageUrl:
          (row.bestSellerId ? row.bySeller[row.bestSellerId]?.imageUrl : null) ?? row.imageUrl,
        cells: Object.fromEntries(
          data.sellers.map((seller) => {
            const listing = row.bySeller[seller.sellerId]
            return [
              seller.sellerId,
              listing
                ? {
                    price: listing.price,
                    pricePerUnit: listing.pricePerUnit,
                    url: listing.listingUrl,
                    oneTime: listing.oneTimeTier
                      ? { tier: listing.oneTimeTier, itemName: listing.itemName, sellerName: seller.sellerName }
                      : undefined,
                  }
                : null,
            ]
          }),
        ),
        cheapestSellerId: row.bestSellerId,
      }))
  })()

  const tiles: SellerTileData[] = (() => {
    if (!data || data.sellers.length < 2) return []
    const packs = data.rows.length
    return sellerStandings(data).map((seller) => ({
      sellerId: seller.sellerId,
      name: seller.name,
      value: seller.best ? `${value.format(seller.best.pricePerUnit)} ${value.unitLong}` : "No prices",
      note: seller.best
        ? `${formatDiamonds(seller.best.quantity)} ${currency.quantityPlural} for ${formatEuro(seller.best.price)}`
        : undefined,
      meta: `wins ${seller.wins} of ${packs} packs`,
      to: `/seller/${seller.sellerId}?gameId=${gameId}`,
      highlight: seller.sellerId === bestSellerId,
    }))
  })()

  const updated = useMemo(() => {
    if (!data || data.sellers.length === 0) return null
    const newest = [...data.sellers].sort(
      (a, b) =>
        snapshotSortTime(b.createdAt, b.snapshotLabel) -
        snapshotSortTime(a.createdAt, a.snapshotLabel),
    )[0]
    return formatRelative(newest.createdAt, newest.snapshotLabel)
  }, [data])

  let title: ReactNode
  let status: ReactNode = null
  let line: ReactNode = null
  let chip: HeroChip | null = null
  if (asking) {
    title = "Hello"
    status = "Which game?"
    line = "Pick one to see who sells it cheapest. You can switch any time."
  } else if (firstLoad) {
    title = ""
  } else if (error) {
    title = "Can't reach goscrape"
    line = error
  } else if (!sellersLoading && sellers.length === 0) {
    title = "No sellers yet"
    line = "Add a seller to start comparing prices."
  } else if (!best) {
    title = "No prices yet"
    line = `Scrape your sellers to see ${gameName} prices.`
  } else {
    title = best.sellerName
    status = `${value.format(best.pricePerUnit)} ${value.unitLong}`
    line = `Cheapest right now · ${formatDiamonds(best.quantity)} ${currency.quantityPlural} for ${formatEuro(best.price)}`
    chip = {
      value: `${data?.sellers.length ?? 0} sellers`,
      label: `updated ${updated}`,
    }
  }

  // When the card is folded, the sellers still show as a strip of avatars in its title row.
  const sellerStrip = !sellersOpen && tiles.length > 0 && (
    <span className="animate-enter flex items-center -space-x-1.5" aria-hidden>
      {tiles.map((tile) => (
        <Avatar key={tile.sellerId} name={tile.name} className="size-7 text-xs ring-2 ring-surface" />
      ))}
    </span>
  )

  const largeToggle = isMl && rows.length > 0 && (
    <Button variant="quiet" size="sm" onClick={() => setLargeFor(showLarge ? null : gameId)}>
      {showLarge ? "Smaller packs only" : "Show larger packs"}
    </Button>
  )

  const usedButton = used.offers.length > 0 && (
    <Button variant="quiet" size="sm" onClick={() => setUsedOpen(true)}>
      Used offers · {used.offers.length}
    </Button>
  )

  return (
    <Screen
      aside={
        <>
          <div className="flex justify-center pt-8 lg:justify-start lg:pt-0">
            <Wordmark />
          </div>

          {!asking && (
            <Pills
              className="mt-7 justify-center lg:justify-start"
              options={GAMES}
              value={gameId}
              onChange={setGame}
            />
          )}

          {scrape.job && !asking ? (
            <ScrapeProgress
              className="mt-8 lg:mt-auto"
              job={scrape.job}
              percent={scrape.percent}
              onStop={() => void scrape.stop()}
              onDismiss={scrape.dismiss}
            />
          ) : (
            <Hero
              // Compact once prices show: the grid is what matters on Home.
              compact={!asking}
              className="mt-10 lg:mt-auto"
              gameId={gameId}
              title={title}
              status={status}
              line={line}
              chip={chip}
              busy={scraping}
              loading={firstLoad}
            />
          )}

          {asking && (
            <Pills
              className="mt-8 justify-center"
              options={GAMES}
              value={null}
              onChange={setGame}
            />
          )}

          {/* While a scrape runs, its panel above has the Stop button. */}
          {!asking && !scraping && (
            <div className="mt-8">
              {!sellersLoading && sellers.length === 0 ? (
                <Button size="lg" className="w-full" render={<Link to="/sellers" />}>
                  Add a seller
                </Button>
              ) : (
                <>
                  <Button
                    size="lg"
                    className="w-full"
                    onClick={() => void scrape.start()}
                    disabled={sellersLoading || scrape.starting}
                  >
                    {scrape.starting ? "Starting…" : "Scrape now"}
                  </Button>
                  {sellers.length > 1 && (
                    <Button
                      variant="quiet"
                      size="sm"
                      className="mt-2 w-full"
                      onClick={() => setPicking(true)}
                      disabled={sellersLoading || scrape.starting}
                    >
                      Choose sellers…
                    </Button>
                  )}
                </>
              )}
            </div>
          )}

          <SellerPickDialog
            open={picking}
            onOpenChange={setPicking}
            sellers={sellers.map((seller) => ({ sellerId: seller.sellerId, name: seller.name }))}
            onScrape={(sellerIds) => void scrape.start(sellerIds)}
          />

          <FooterLinks className="mt-auto hidden justify-center gap-2 pt-8 lg:flex" />
        </>
      }
    >
      {firstLoad && (
        <>
          <Group
            title="Sellers"
            className="mt-8 lg:mt-0 lg:shrink-0"
            collapsed={!sellersOpen}
            onToggle={toggleSellers}
          >
            {/* The seller list arrives well before the prices: show the names
                straight away, with placeholders where their prices will go. */}
            {sellers.length > 1 ? (
              <SellerTiles
                className="px-1"
                tiles={sellers.map((seller) => ({
                  sellerId: seller.sellerId,
                  name: seller.name,
                  to: `/seller/${seller.sellerId}?gameId=${gameId}`,
                  loading: true,
                }))}
              />
            ) : (
              <TilesSkeleton count={Math.max(sellers.length, 2)} />
            )}
          </Group>
          <ListSkeleton title="Cheapest by pack" scroll className="mt-4 lg:mt-0" />
        </>
      )}

      {tiles.length > 0 && (
        <Group
          title="Sellers"
          action={sellerStrip || undefined}
          className={cn("mt-8 lg:mt-0 lg:shrink-0", loading && "stale")}
          collapsed={!sellersOpen}
          onToggle={toggleSellers}
        >
          <SellerTiles tiles={tiles} className="px-1" />
        </Group>
      )}

      {rows.length > 0 && (
        <>
          <PriceList
            rows={rows}
            gameId={gameId}
            title="Cheapest by pack"
            onOneTime={setMarking}
            className={cn("lg:hidden", tiles.length > 0 ? "mt-4" : "mt-8", loading && "stale")}
          />
          <PriceMatrix
            rows={matrix}
            // In the tiles' order, most wins first; a seller with nothing to buy gets no column.
            sellers={(data?.sellers ?? [])
              .filter((seller) => seller.itemCount > 0)
              .sort((a, b) => (data?.summary.winCounts[b.sellerId] ?? 0) - (data?.summary.winCounts[a.sellerId] ?? 0))
              .map((seller) => ({
                sellerId: seller.sellerId,
                name: seller.sellerName,
              }))}
            gameId={gameId}
            title={data && data.sellers.length > 1 ? "Price by seller" : "Prices"}
            action={
              largeToggle || usedButton ? (
                <>
                  {usedButton}
                  {largeToggle}
                </>
              ) : null
            }
            onOneTime={setMarking}
            scroll
            paneToggle
            // Never squeezed to a sliver when the Sellers card is open: past
            // this height the page scrolls instead.
            className={cn("hidden lg:flex lg:min-h-[26rem]", loading && "stale")}
          />
        </>
      )}

      {(largeToggle || usedButton) && (
        <div className="mt-2 flex justify-center gap-1 lg:hidden">
          {largeToggle}
          {usedButton}
        </div>
      )}

      <MarkUsedDialog
        offer={marking}
        onOpenChange={(open) => !open && setMarking(null)}
        onConfirm={(offer) => used.markUsed(offer)}
      />
      <UsedOffersDialog
        open={usedOpen}
        onOpenChange={setUsedOpen}
        offers={used.offers}
        onShowAgain={used.showAgain}
      />

      <FooterLinks className="flex justify-center gap-2 py-8 lg:hidden" />
    </Screen>
  )
}
