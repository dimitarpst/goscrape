import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowDownAZ,
  ArrowDownUp,
  ArrowLeft,
  Crown,
  Gamepad2,
  GitCompareArrows,
  Layers,
  RefreshCw,
  Scale,
  Store,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
  Zap,
} from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { ScrapeOverlay } from "@/components/ScrapeOverlay"
import { CrossSellerCard } from "@/components/market/CrossSellerCard"
import { BestDealsPanel } from "@/components/market/BestDealsPanel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import { useBatchScraper } from "@/hooks/useBatchScraper"
import { useSellers } from "@/hooks/useSellers"
import { useRegisterPageContext } from "@/context/ChatContext"
import {
  fetchCrossCompare,
  fetchLatestSnapshots,
  fetchSnapshots,
  type SnapshotSummary,
} from "@/lib/api"
import { formatSnapshotLong } from "@/lib/datetime"
import { formatDiamonds, formatPpd } from "@/lib/format"
import { PGR_GAME_ID, PGR_GAME_NAME, resolveGameName } from "@/lib/gameConfig"
import { flattenCrossSellerDeals } from "@/lib/marketDeals"
import { getSortOptions, sortCrossSellerRows, type SortKey } from "@/lib/sort"
import { DEFAULT_GAME_ID, DEFAULT_GAME_NAME, type CrossSellerResponse } from "@/types"
import type { LucideIcon } from "lucide-react"
import { useAccess } from "@/context/AccessContext"

const SORT_ICONS: Partial<Record<SortKey, LucideIcon>> = {
  "ppd-asc": TrendingDown,
  "ppd-desc": TrendingUp,
  "price-asc": Wallet,
  "price-desc": Wallet,
  "name-asc": ArrowDownAZ,
  "page-asc": Layers,
}

type MarketFilter = "matched" | "all" | "big-spread"

export function MarketPage() {
  const { canManage } = useAccess()
  const [searchParams, setSearchParams] = useSearchParams()
  const gameId = searchParams.get("gameId") ?? DEFAULT_GAME_ID
  const { sellers: allSellers, loading: sellersLoading } = useSellers()

  const [selectedSellerIds, setSelectedSellerIds] = useState<string[]>([])
  const [snapshotOverrides, setSnapshotOverrides] = useState<
    Record<string, number>
  >({})
  const [snapshotOptions, setSnapshotOptions] = useState<
    Record<string, SnapshotSummary[]>
  >({})
  const [data, setData] = useState<CrossSellerResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<MarketFilter>("all")
  const [sortKey, setSortKey] = useState<SortKey>("ppd-asc")

  const gameName = resolveGameName(gameId, data?.gameName)
  const sortOptions = getSortOptions(gameId)
  const batchScrape = useBatchScraper(gameId, gameName)
  const batchSavedRef = useRef(0)
  const showScrapeOverlay = batchScrape.isRunning || batchScrape.isPaused

  const selectedSellerNames = useMemo(
    () =>
      selectedSellerIds.map(
        (id) =>
          allSellers.find((seller) => seller.sellerId === id)?.name ?? id,
      ),
    [allSellers, selectedSellerIds],
  )

  useRegisterPageContext(
    useMemo(
      () => ({
        page: "market" as const,
        gameId,
        gameName,
        selectedSellerIds,
        selectedSellerNames,
      }),
      [gameId, gameName, selectedSellerIds, selectedSellerNames],
    ),
  )

  useEffect(() => {
    const params = new URLSearchParams(searchParams)
    const current = params.get("sellers")
    const next =
      selectedSellerIds.length >= 2 ? selectedSellerIds.join(",") : null

    if ((next ?? "") === (current ?? "")) return

    if (next) params.set("sellers", next)
    else params.delete("sellers")

    setSearchParams(params, { replace: true })
  }, [searchParams, selectedSellerIds, setSearchParams])

  const setGameId = (nextGameId: string) => {
    const params = new URLSearchParams(searchParams)
    params.set("gameId", nextGameId)
    setSearchParams(params)
  }

  const loadMarket = useCallback(async (sellerIds: string[]) => {
    if (sellerIds.length < 2) {
      setData(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const optionsEntries = await Promise.all(
        sellerIds.map(async (sellerId) => {
          const snapshots = await fetchSnapshots(sellerId, gameId)
          return [sellerId, snapshots] as const
        }),
      )
      setSnapshotOptions(Object.fromEntries(optionsEntries))

      const result = await fetchCrossCompare({
        gameId,
        sellerIds,
        snapshotMap: snapshotOverrides,
      })
      setData(result)
    } catch (err) {
      setError((err as Error).message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [gameId, snapshotOverrides])

  useEffect(() => {
    let cancelled = false

    async function init() {
      setLoading(true)
      setError(null)
      setSnapshotOverrides({})

      try {
        const latest = await fetchLatestSnapshots(gameId)
        if (cancelled) return

        const availableIds = latest.map((entry) => entry.sellerId)
        const urlSellers =
          searchParams
            .get("sellers")
            ?.split(",")
            .map((id) => id.trim())
            .filter(Boolean) ?? []
        const validUrlSellers = urlSellers.filter((id) =>
          availableIds.includes(id),
        )

        setSelectedSellerIds((prev) => {
          if (validUrlSellers.length >= 2) return validUrlSellers
          const kept = prev.filter((id) => availableIds.includes(id))
          return kept.length >= 2 ? kept : availableIds
        })
      } catch (err) {
        if (cancelled) return
        const fallbackIds = allSellers.map((s) => s.sellerId)
        if (fallbackIds.length >= 2) {
          setSelectedSellerIds(fallbackIds)
        } else {
          setError((err as Error).message)
          setLoading(false)
        }
      }
    }

    if (sellersLoading) return

    void init()
    return () => {
      cancelled = true
    }
  }, [gameId, allSellers, sellersLoading, searchParams])

  useEffect(() => {
    if (selectedSellerIds.length < 2) {
      setData(null)
      if (!error) setLoading(false)
      return
    }
    void loadMarket(selectedSellerIds)
  }, [selectedSellerIds, snapshotOverrides, loadMarket])

  useEffect(() => {
    if (!batchScrape.isComplete || batchScrape.runId === 0) return
    if (batchSavedRef.current === batchScrape.runId) return

    batchSavedRef.current = batchScrape.runId
    setSnapshotOverrides({})
    void loadMarket(selectedSellerIds)
    toast.success("All sellers scraped", {
      description: `Fresh ${gameName} snapshots saved for today.`,
    })
  }, [
    batchScrape.isComplete,
    batchScrape.runId,
    gameName,
    loadMarket,
    selectedSellerIds,
  ])

  const scrapeTargets = useMemo(
    () =>
      selectedSellerIds.map((sellerId) => ({
        sellerId,
        sellerName:
          allSellers.find((seller) => seller.sellerId === sellerId)?.name ??
          sellerId,
      })),
    [allSellers, selectedSellerIds],
  )

  const handleScrapeAll = () => {
    void batchScrape.start(scrapeTargets)
  }

  const toggleSeller = (sellerId: string) => {
    setSelectedSellerIds((prev) => {
      if (prev.includes(sellerId)) {
        if (prev.length <= 2) return prev
        return prev.filter((id) => id !== sellerId)
      }
      return [...prev, sellerId]
    })
  }

  const allDeals = useMemo(
    () => (data ? flattenCrossSellerDeals(data) : []),
    [data],
  )

  const filteredRows = useMemo(() => {
    if (!data) return []

    let rows = data.rows

    if (filter === "matched") {
      rows = rows.filter((row) => row.sellerCount >= 2)
    } else if (filter === "big-spread") {
      rows = rows.filter(
        (row) =>
          row.sellerCount >= 2 &&
          row.spreadPct !== "N/A" &&
          parseFloat(row.spreadPct) >= 3,
      )
    }

    return sortCrossSellerRows(rows, sortKey)
  }, [data, filter, sortKey])

  const winLeader = useMemo(() => {
    if (!data?.summary.winCounts) return null
    const entries = Object.entries(data.summary.winCounts).filter(
      ([, count]) => count > 0,
    )
    if (entries.length === 0) return null
    entries.sort((a, b) => b[1] - a[1])
    const [sellerId, count] = entries[0]
    const name =
      data.sellers.find((s) => s.sellerId === sellerId)?.sellerName ?? sellerId
    return { sellerId, name, count }
  }, [data])

  return (
    <div className="space-y-8">
      <ScrapeOverlay
        open={showScrapeOverlay}
        status={batchScrape.status}
        sellerName={batchScrape.currentSellerName}
        currentPage={batchScrape.currentPage}
        totalPages={batchScrape.currentSellerTotalPages}
        itemCount={batchScrape.itemCount}
        progress={batchScrape.progress}
        batchLabel={
          batchScrape.sellerCount > 0
            ? `Seller ${batchScrape.currentSellerIndex + 1} of ${batchScrape.sellerCount}`
            : undefined
        }
        onPause={batchScrape.pause}
        onResume={batchScrape.resume}
        onStop={batchScrape.stop}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mb-3"
            render={<Link to="/" />}
          >
            <ArrowLeft data-icon="inline-start" />
            Home
          </Button>
          <p className="flex items-center gap-2 font-mono text-xs tracking-[0.3em] text-primary uppercase">
            <Scale className="size-3.5" />
            Cross-seller market
          </p>
          <h1 className="font-display mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
            Best offer overall
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Match listings across sellers by pack size and find who has the
            cheapest true €/unit for the same product.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant={gameId === DEFAULT_GAME_ID ? "default" : "outline"}
            size="sm"
            onClick={() => setGameId(DEFAULT_GAME_ID)}
            disabled={showScrapeOverlay}
          >
            Mobile Legends
          </Button>
          <Button
            variant={gameId === PGR_GAME_ID ? "default" : "outline"}
            size="sm"
            onClick={() => setGameId(PGR_GAME_ID)}
            disabled={showScrapeOverlay}
          >
            PGR
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadMarket(selectedSellerIds)}
            disabled={loading || showScrapeOverlay}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} data-icon="inline-start" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={handleScrapeAll}
            disabled={
              !canManage || showScrapeOverlay || selectedSellerIds.length === 0
            }
            className="shadow-[0_0_24px_-8px_color-mix(in_srgb,#ff7670_70%,transparent)]"
          >
            <Zap data-icon="inline-start" />
            Scrape all selected
          </Button>
        </div>
      </div>

      <Card className="rounded-3xl border-border/80 bg-card/60 backdrop-blur">
        <CardContent className="space-y-6 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Gamepad2 className="size-4 text-primary/80" />
            <span className="font-medium">{gameName}</span>
            <Badge variant="secondary">{selectedSellerIds.length} sellers selected</Badge>
          </div>

          <div className="flex flex-wrap gap-2">
            {allSellers.map((seller) => {
              const active = selectedSellerIds.includes(seller.sellerId)
              return (
                <Button
                  key={seller.sellerId}
                  variant={active ? "default" : "outline"}
                  size="sm"
                  onClick={() => toggleSeller(seller.sellerId)}
                  disabled={showScrapeOverlay}
                >
                  <Store data-icon="inline-start" />
                  {seller.name}
                </Button>
              )
            })}
          </div>

          {data && data.sellers.length > 0 && (
            <div className="space-y-3 border-t border-border/60 pt-5">
              <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
                Snapshot sources
              </p>
              <div className="grid gap-3 lg:grid-cols-2">
                {data.sellers.map((seller) => (
                  <div
                    key={seller.sellerId}
                    className="flex flex-col gap-2 rounded-2xl border border-border/60 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-semibold">{seller.sellerName}</p>
                      <p className="text-xs text-muted-foreground">
                        {seller.itemCount} listings ·{" "}
                        {formatSnapshotLong(
                          seller.createdAt,
                          seller.snapshotLabel,
                        )}
                      </p>
                    </div>
                    <Select
                      value={String(
                        snapshotOverrides[seller.sellerId] ?? seller.snapshotId,
                      )}
                      onValueChange={(value) => {
                        if (!value) return
                        setSnapshotOverrides((prev) => ({
                          ...prev,
                          [seller.sellerId]: Number(value),
                        }))
                      }}
                    >
                      <SelectTrigger className="w-full sm:w-56">
                        Pick snapshot
                      </SelectTrigger>
                      <SelectContent>
                        {(snapshotOptions[seller.sellerId] ?? []).map(
                          (snapshot) => (
                            <SelectItem
                              key={snapshot.id}
                              value={String(snapshot.id)}
                            >
                              {formatSnapshotLong(
                                snapshot.createdAt,
                                snapshot.label,
                              )}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {loading ? (
        <Card className="border-dashed">
          <CardContent className="py-20 text-center text-muted-foreground">
            Building cross-seller comparison…
          </CardContent>
        </Card>
      ) : error ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="py-10 text-center">
            <p className="font-medium">{error}</p>
            <Button className="mt-4" onClick={() => void loadMarket(selectedSellerIds)}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !data || data.sellers.length < 2 ? (
        <Card className="border-dashed">
          <CardContent className="space-y-3 py-20 text-center">
            <GitCompareArrows className="mx-auto size-10 text-primary/70" />
            <h3 className="font-display text-2xl font-bold">
              Need at least two sellers
            </h3>
            <p className="mx-auto max-w-md text-muted-foreground">
              Scrape and save snapshots for two or more sellers on{" "}
              {gameId === DEFAULT_GAME_ID ? DEFAULT_GAME_NAME : PGR_GAME_NAME}{" "}
              first, then come back to compare the market.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="rounded-2xl border-emerald-500/25 bg-emerald-500/5">
              <CardContent className="p-5">
                <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  Best €/diamond
                </p>
                {data.summary.bestOverall ? (
                  <>
                    <p className="font-display mt-2 text-2xl font-bold leading-tight text-emerald-400">
                      {data.summary.bestOverall.sellerName}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {formatDiamonds(data.summary.bestOverall.quantity)} at{" "}
                      {formatPpd(data.summary.bestOverall.pricePerUnit)}/unit
                      {data.summary.bestOverall.exclusive
                        ? " · exclusive pack"
                        : ""}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-muted-foreground">No listings yet</p>
                )}
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/60">
              <CardContent className="p-5">
                <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  All offers
                </p>
                <p className="font-display mt-2 text-4xl font-bold">
                  {data.summary.totalOffers ?? allDeals.length}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Every pack size from selected sellers
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/60">
              <CardContent className="p-5">
                <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  Head-to-head
                </p>
                <p className="font-display mt-2 text-4xl font-bold">
                  {data.summary.matchedAcrossSellers}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Same pack size on 2+ sellers
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/60">
              <CardContent className="p-5">
                <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  Avg spread
                </p>
                <p className="font-display mt-2 text-4xl font-bold text-primary">
                  {data.summary.avgSpreadPct != null
                    ? `${data.summary.avgSpreadPct.toFixed(1)}%`
                    : "—"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  €/unit gap between cheapest & priciest
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/60">
              <CardContent className="p-5">
                <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  Cheapest wins
                </p>
                {winLeader ? (
                  <>
                    <p className="font-display mt-2 text-2xl font-bold leading-tight">
                      {winLeader.name}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-emerald-400">
                      <Trophy className="size-4" />
                      Best €/unit on {winLeader.count} matched packs
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-muted-foreground">No matches yet</p>
                )}
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 bg-card/60">
              <CardContent className="p-5">
                <p className="font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                  Win breakdown
                </p>
                <div className="mt-3 space-y-1.5">
                  {data.sellers.map((seller) => (
                    <div
                      key={seller.sellerId}
                      className="flex items-center justify-between text-sm"
                    >
                      <span className="truncate">{seller.sellerName}</span>
                      <span className="flex items-center gap-1 font-semibold">
                        {winLeader?.sellerId === seller.sellerId && (
                          <Crown className="size-3.5 text-emerald-400" />
                        )}
                        {data.summary.winCounts[seller.sellerId] ?? 0}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <BestDealsPanel deals={allDeals} gameId={gameId} />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", "All packs"],
                  ["matched", "Head-to-head"],
                  ["big-spread", "Big spreads (3%+)"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  variant={filter === key ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilter(key)}
                >
                  {label}
                </Button>
              ))}
            </div>

            <Select
              value={sortKey}
              onValueChange={(value) => value && setSortKey(value as SortKey)}
            >
              <SelectTrigger className="h-10 w-full min-w-[220px] gap-2 sm:w-auto">
                <ArrowDownUp className="size-4 shrink-0 text-primary/80" />
                <span className="truncate">
                  {sortOptions.find((option) => option.key === sortKey)?.label}
                </span>
              </SelectTrigger>
              <SelectContent>
                {sortOptions.map((option) => {
                  const Icon = SORT_ICONS[option.key]
                  const isQuantitySort =
                    option.key === "diamonds-desc" || option.key === "diamonds-asc"

                  return (
                    <SelectItem key={option.key} value={option.key}>
                      <span className="flex items-center gap-2">
                        {isQuantitySort ? (
                          <CurrencyIcon gameId={gameId} size="xs" />
                        ) : (
                          Icon && <Icon className="size-3.5" />
                        )}
                        {option.label}
                      </span>
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>

          {filteredRows.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-16 text-center text-muted-foreground">
                No listings match this filter.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {filteredRows.map((row) => (
                <CrossSellerCard
                  key={row.matchKey}
                  row={row}
                  sellers={data.sellers}
                  gameId={gameId}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
