import { useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowLeft,
  ExternalLink,
  Filter,
  Gamepad2,
  GitCompareArrows,
  Globe,
  History,
  Scale,
  Trash2,
  Zap,
} from "lucide-react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { DiamondCardGrid } from "@/components/DiamondCardGrid"
import { ScrapeOverlay } from "@/components/ScrapeOverlay"
import { SnapshotHistoryStrip } from "@/components/SnapshotHistoryStrip"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import { useScraper } from "@/hooks/useScraper"
import { useSellers } from "@/hooks/useSellers"
import { useRegisterPageContext } from "@/context/ChatContext"
import {
  deleteSnapshot,
  fetchSnapshots,
  loadSnapshot,
  saveSnapshot,
} from "@/lib/api"
import { formatSnapshotLong, formatSnapshotParts } from "@/lib/datetime"
import { PGR_GAME_ID, PGR_GAME_NAME } from "@/lib/gameConfig"
import { fetchSellerGames, sellerStoreUrl } from "@/lib/sellers"
import {
  countHiddenMlItems,
  filterMobileLegendsItems,
  isMobileLegendsGame,
} from "@/lib/mlFilters"
import {
  countHiddenRegionalItems,
  filterGlobalItems,
} from "@/lib/regionFilters"
import {
  DEFAULT_GAME_ID,
  DEFAULT_GAME_NAME,
  ML_DEFAULT_MAX_DIAMONDS,
  ML_EXPANDED_MAX_DIAMONDS,
  type DiamondItem,
  type GameOption,
} from "@/types"
import type { SnapshotSummary } from "@/lib/api"
import { useAccess } from "@/context/AccessContext"

export function SellerPage() {
  const { canManage } = useAccess()
  const { sellerId = "" } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { sellers, loading, removeSeller } = useSellers()
  const savedRunRef = useRef<number | null>(null)

  const seller = sellers.find((entry) => entry.sellerId === sellerId)
  const [gameId, setGameId] = useState(DEFAULT_GAME_ID)
  const [games, setGames] = useState<GameOption[]>([])
  const [gamesLoading, setGamesLoading] = useState(true)
  const [showGamePicker, setShowGamePicker] = useState(false)
  const [showLargeMlPacks, setShowLargeMlPacks] = useState(false)
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([])
  const [viewingSnapshotId, setViewingSnapshotId] = useState<string | null>(null)
  const [viewingSnapshotGameId, setViewingSnapshotGameId] = useState<string | null>(
    null,
  )
  const [snapshotItems, setSnapshotItems] = useState<DiamondItem[]>([])
  const [snapshotLoadingId, setSnapshotLoadingId] = useState<string | null>(null)
  const [snapshotDeletingId, setSnapshotDeletingId] = useState<string | null>(
    null,
  )

  const {
    data,
    status,
    currentPage,
    totalPages,
    scrapeRunId,
    start,
    pause,
    resume,
    stop,
    isComplete,
    isRunning,
    isPaused,
  } = useScraper(sellerId, gameId, Boolean(seller))

  const dataRef = useRef(data)
  dataRef.current = data

  useEffect(() => {
    if (!seller) return

    setGamesLoading(true)
    setShowGamePicker(false)
    setShowLargeMlPacks(false)
    fetchSellerGames(sellerId)
      .then((options) => {
        setGames(options)
        const queryGameId = searchParams.get("gameId")
        const queryGame = options.find((game) => game.id === queryGameId)
        if (queryGame) {
          setGameId(queryGame.id)
          setShowGamePicker(queryGame.id !== DEFAULT_GAME_ID)
          return
        }
        const hasDefault = options.some((game) => game.id === DEFAULT_GAME_ID)
        setGameId(hasDefault ? DEFAULT_GAME_ID : (options[0]?.id ?? DEFAULT_GAME_ID))
      })
      .catch(() => setGames([]))
      .finally(() => setGamesLoading(false))
  }, [searchParams, seller, sellerId])

  useEffect(() => {
    if (!sellerId) return
    fetchSnapshots(sellerId, gameId)
      .then(setSnapshots)
      .catch(() => setSnapshots([]))
  }, [sellerId, gameId, isComplete, scrapeRunId])

  useEffect(() => {
    if (!isRunning) return
    setViewingSnapshotId(null)
    setSnapshotItems([])
  }, [isRunning])

  useEffect(() => {
    setViewingSnapshotId(null)
    setViewingSnapshotGameId(null)
    setSnapshotItems([])
  }, [gameId])

  useEffect(() => {
    const snapshotParam = searchParams.get("snapshot")
    if (!snapshotParam) return
    if (!snapshots.some((entry) => String(entry.id) === snapshotParam)) return

    let cancelled = false
    setSnapshotLoadingId(snapshotParam)

    loadSnapshot(Number(snapshotParam))
      .then((snapshot) => {
        if (cancelled) return
        setSnapshotItems(snapshot.items)
        setViewingSnapshotId(snapshotParam)
        setViewingSnapshotGameId(snapshot.gameId)
      })
      .catch((error) => {
        if (cancelled) return
        toast.error("Could not load snapshot", {
          description: (error as Error).message,
        })
      })
      .finally(() => {
        if (!cancelled) setSnapshotLoadingId(null)
      })

    return () => {
      cancelled = true
    }
  }, [searchParams, snapshots])

  const handleViewSnapshot = async (snapshotId: string) => {
    setSnapshotLoadingId(snapshotId)
    try {
      const snapshot = await loadSnapshot(Number(snapshotId))
      setSnapshotItems(snapshot.items)
      setViewingSnapshotId(snapshotId)
      setViewingSnapshotGameId(snapshot.gameId)
    } catch (error) {
      toast.error("Could not load snapshot", {
        description: (error as Error).message,
      })
    } finally {
      setSnapshotLoadingId(null)
    }
  }

  const clearSnapshotView = () => {
    setViewingSnapshotId(null)
    setViewingSnapshotGameId(null)
    setSnapshotItems([])
  }

  const handleDeleteSnapshot = async (snapshotId: string) => {
    const snapshot = snapshots.find((entry) => String(entry.id) === snapshotId)
    const label = snapshot
      ? formatSnapshotParts(snapshot.createdAt, snapshot.label).long
      : "this scrape"

    if (!window.confirm(`Delete saved scrape from ${label}? This cannot be undone.`)) {
      return
    }

    setSnapshotDeletingId(snapshotId)
    try {
      await deleteSnapshot(Number(snapshotId))
      if (viewingSnapshotId === snapshotId) {
        clearSnapshotView()
      }
      const updated = await fetchSnapshots(sellerId, gameId)
      setSnapshots(updated)
      toast.success("Scrape deleted")
    } catch (error) {
      toast.error("Could not delete scrape", {
        description: (error as Error).message,
      })
    } finally {
      setSnapshotDeletingId(null)
    }
  }

  const selectedGame = games.find((game) => game.id === gameId)?.name
  const isMobileLegends = gameId === DEFAULT_GAME_ID
  const activeGameName =
    selectedGame ??
    (isMobileLegends ? DEFAULT_GAME_NAME : "Select game")

  useRegisterPageContext(
    useMemo(
      () => ({
        page: "seller" as const,
        sellerId,
        sellerName: seller?.name,
        gameId,
        gameName: activeGameName,
      }),
      [activeGameName, gameId, seller?.name, sellerId],
    ),
  )

  useEffect(() => {
    if (!isComplete || dataRef.current.length === 0 || scrapeRunId === 0) return
    if (savedRunRef.current === scrapeRunId) return

    savedRunRef.current = scrapeRunId

    void saveSnapshot(sellerId, dataRef.current, gameId, activeGameName)
      .then((saved) => {
        toast.success("Saved to history", {
          description: formatSnapshotLong(saved.createdAt, saved.label),
        })
        fetchSnapshots(sellerId, gameId).then(setSnapshots).catch(() => {})
      })
      .catch((error) => {
        savedRunRef.current = null
        toast.error("Could not save scrape", {
          description: (error as Error).message,
        })
      })
  }, [activeGameName, gameId, isComplete, scrapeRunId, sellerId])

  const progress =
    status === "complete"
      ? 100
      : Math.round(
          ((Math.min(currentPage, totalPages) - 1) / totalPages) * 100,
        )

  const handleRemove = async () => {
    await removeSeller(sellerId)
    toast.success("Seller removed")
    navigate("/")
  }

  const showOverlay = isRunning || isPaused
  const usingAlternateGame = showGamePicker || !isMobileLegends

  const sellerHasGame = (id: string) => games.some((game) => game.id === id)

  const selectGame = (id: string) => {
    setGameId(id)
    setShowGamePicker(id !== DEFAULT_GAME_ID)
    if (id === DEFAULT_GAME_ID) {
      setShowLargeMlPacks(false)
    }
  }

  const quickGames = [
    { id: DEFAULT_GAME_ID, label: "Mobile Legends" },
    { id: PGR_GAME_ID, label: "PGR" },
  ] as const

  const sourceDeals = viewingSnapshotId ? snapshotItems : data
  const viewingSnapshot = snapshots.find(
    (snapshot) => String(snapshot.id) === viewingSnapshotId,
  )
  const displayGameId = viewingSnapshotGameId ?? gameId
  const displayIsMobileLegends = isMobileLegendsGame(displayGameId)

  const globalDeals = useMemo(() => {
    if (!displayIsMobileLegends) return sourceDeals
    return filterGlobalItems(sourceDeals)
  }, [displayIsMobileLegends, sourceDeals])

  const displayedDeals = useMemo(() => {
    if (!displayIsMobileLegends) return globalDeals
    return filterMobileLegendsItems(globalDeals, showLargeMlPacks)
  }, [displayIsMobileLegends, globalDeals, showLargeMlPacks])

  const hiddenRegionalDeals = useMemo(() => {
    if (!displayIsMobileLegends) return 0
    return countHiddenRegionalItems(sourceDeals)
  }, [displayIsMobileLegends, sourceDeals])

  const hiddenMlDeals = useMemo(() => {
    if (!displayIsMobileLegends) return 0
    return countHiddenMlItems(globalDeals, showLargeMlPacks)
  }, [displayIsMobileLegends, globalDeals, showLargeMlPacks])

  const showHistoryStrip =
    snapshots.length > 0 && (sourceDeals.length === 0 || viewingSnapshotId)

  if (loading) {
    return (
      <div className="py-24 text-center">
        <p className="font-mono text-sm tracking-widest text-muted-foreground uppercase">
          Loading seller
        </p>
      </div>
    )
  }

  if (!seller) {
    return (
      <div className="space-y-4 py-24 text-center">
        <p className="text-lg text-muted-foreground">Seller not found.</p>
        <Button render={<Link to="/" />}>Back to hub</Button>
      </div>
    )
  }

  return (
    <>
      <ScrapeOverlay
        open={showOverlay}
        status={status}
        sellerName={seller.name}
        currentPage={currentPage}
        totalPages={totalPages}
        itemCount={data.length}
        progress={progress}
        onPause={pause}
        onResume={resume}
        onStop={stop}
      />

      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-4">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 gap-2 text-muted-foreground"
              render={<Link to="/" />}
            >
              <ArrowLeft className="size-4" />
              All sellers
            </Button>

            <div>
              <p className="font-mono text-xs tracking-[0.3em] text-primary uppercase">
                Seller {seller.sellerId}
              </p>
              <h1 className="font-display mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
                {seller.name}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewingSnapshotId && viewingSnapshot && (
              <Badge variant="secondary" className="gap-1.5 px-3 py-1 text-sm">
                <History className="size-3.5" />
                Viewing archive
              </Badge>
            )}
            {isComplete && !viewingSnapshotId && (
              <Badge className="gap-1.5 px-3 py-1 text-sm">
                <History className="size-3.5" />
                In history
              </Badge>
            )}
            <a
              href={sellerStoreUrl(seller.sellerId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              Kaleoz
              <ExternalLink className="size-3.5" />
            </a>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => void handleRemove()}
              disabled={!canManage || isRunning || isPaused}
            >
              <Trash2 className="size-4" />
              Remove
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-3xl border border-border/70 bg-card/50 p-5 backdrop-blur lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-3">
            <div className="flex items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Gamepad2 className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
                  {usingAlternateGame ? "Custom game" : "Default game"}
                </p>
                <p className="font-display truncate text-xl font-bold tracking-tight sm:text-2xl">
                  {activeGameName}
                </p>
                <p className="text-sm text-muted-foreground">
                  {totalPages} page{totalPages === 1 ? "" : "s"} on Kaleoz
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {quickGames.map((game) => {
                const isActive = gameId === game.id
                const isAvailable = sellerHasGame(game.id)

                return (
                  <Button
                    key={game.id}
                    type="button"
                    size="sm"
                    variant={isActive ? "default" : "outline"}
                    className={
                      isActive
                        ? "shadow-[0_0_20px_-6px_color-mix(in_srgb,#ff7670_60%,transparent)]"
                        : ""
                    }
                    disabled={!isAvailable || showOverlay || gamesLoading}
                    title={
                      game.id === PGR_GAME_ID ? PGR_GAME_NAME : DEFAULT_GAME_NAME
                    }
                    onClick={() => selectGame(game.id)}
                  >
                    {game.label}
                  </Button>
                )
              })}
            </div>

            {usingAlternateGame && (
              <Select
                value={gameId}
                onValueChange={(value) => value && selectGame(value)}
                disabled={
                  gamesLoading || isRunning || isPaused || games.length === 0
                }
              >
                <SelectTrigger className="h-11 w-full max-w-md">
                  <span className="truncate text-left">
                    {gamesLoading ? "Loading games…" : activeGameName}
                  </span>
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {games.map((game) => (
                    <SelectItem key={game.id} value={game.id}>
                      {game.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isMobileLegends && !showGamePicker ? (
              <Button
                variant="outline"
                className="h-12 px-6"
                onClick={() => setShowGamePicker(true)}
                disabled={showOverlay || gamesLoading}
              >
                Choose another game
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="h-12 px-4 text-muted-foreground"
                onClick={() => selectGame(DEFAULT_GAME_ID)}
                disabled={showOverlay || gamesLoading}
              >
                Back to Mobile Legends
              </Button>
            )}

            <Button
              size="lg"
              onClick={() => void start()}
              disabled={!canManage || showOverlay}
              className="h-12 gap-2 px-8 text-base font-semibold shadow-[0_0_32px_-8px_color-mix(in_srgb,#ff7670_70%,transparent)]"
            >
              <Zap className="size-4" />
              {data.length > 0 && !showOverlay ? "Scrape again" : "Start scraping"}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">
              Deals
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Estimated card total = (listed + €0.22) ÷ 0.956 · scrapes auto-save to history
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="lg"
              className="gap-2"
              render={<Link to={`/market?gameId=${gameId}`} />}
            >
              <Scale className="size-4" />
              Compare sellers
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="gap-2"
              render={<Link to={`/seller/${sellerId}/compare?gameId=${gameId}`} />}
            >
              <GitCompareArrows className="size-4" />
              Compare history
            </Button>
          </div>
        </div>

        {viewingSnapshot && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
            <p className="text-sm">
              <span className="text-muted-foreground">Showing saved scrape · </span>
              <span className="font-medium">
                {formatSnapshotParts(viewingSnapshot.createdAt, viewingSnapshot.label).long}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="destructive"
                size="sm"
                className="gap-1.5"
                disabled={!canManage || Boolean(snapshotDeletingId)}
                onClick={() =>
                  viewingSnapshotId &&
                  void handleDeleteSnapshot(viewingSnapshotId)
                }
              >
                <Trash2 className="size-3.5" />
                Delete
              </Button>
              <Button variant="ghost" size="sm" onClick={clearSnapshotView}>
                Exit archive
              </Button>
            </div>
          </div>
        )}

        {showHistoryStrip && (
          <SnapshotHistoryStrip
            snapshots={snapshots}
            selectedId={viewingSnapshotId}
            loadingId={snapshotLoadingId}
            deletingId={snapshotDeletingId}
            onSelect={(id) => void handleViewSnapshot(id)}
            onDelete={(id) => void handleDeleteSnapshot(id)}
          />
        )}

        {sourceDeals.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-muted/20 px-4 py-3">
            {displayIsMobileLegends && (
              <>
                <Badge variant="secondary" className="gap-1.5 px-3 py-1">
                  <Globe className="size-3.5" />
                  Global only
                </Badge>
                {hiddenRegionalDeals > 0 && (
                  <span className="text-sm text-muted-foreground">
                    {hiddenRegionalDeals} regional listing
                    {hiddenRegionalDeals === 1 ? "" : "s"} hidden
                  </span>
                )}
              </>
            )}

            {displayIsMobileLegends && globalDeals.length > 0 && (
              <>
                <Badge variant="secondary" className="gap-1.5 px-3 py-1">
                  <Filter className="size-3.5" />
                  {showLargeMlPacks
                    ? `Up to ${ML_EXPANDED_MAX_DIAMONDS.toLocaleString()} diamonds`
                    : `Up to ${ML_DEFAULT_MAX_DIAMONDS.toLocaleString()} diamonds`}
                </Badge>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowLargeMlPacks((value) => !value)}
                >
                  {showLargeMlPacks
                    ? "Smaller packs only"
                    : `Show up to ${ML_EXPANDED_MAX_DIAMONDS.toLocaleString()}`}
                </Button>
                {hiddenMlDeals > 0 && (
                  <span className="text-sm text-muted-foreground">
                    {hiddenMlDeals} large pack{hiddenMlDeals === 1 ? "" : "s"} hidden
                    {showLargeMlPacks ? " (5,000+ never shown)" : ""}
                  </span>
                )}
              </>
            )}
          </div>
        )}

        <DiamondCardGrid
          data={displayedDeals}
          gameId={displayGameId}
          hasHistory={snapshots.length > 0}
        />
      </div>
    </>
  )
}
