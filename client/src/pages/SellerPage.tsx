import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { Group } from "@/components/Group"
import { OptionDialog } from "@/components/OptionDialog"
import { Pills, type PillOption } from "@/components/Pills"
import { PriceList, type PriceRowData } from "@/components/PriceList"
import { Row } from "@/components/Row"
import { ScreenTopBar } from "@/components/ScreenTopBar"
import { Spinner } from "@/components/Spinner"
import { Button } from "@/components/ui/button"
import { useRegisterPageContext } from "@/context/ChatContext"
import { useScraper } from "@/hooks/useScraper"
import { useSellers } from "@/hooks/useSellers"
import {
  deleteSnapshot,
  fetchSnapshots,
  loadSnapshot,
  saveSnapshot,
  type SnapshotSummary,
} from "@/lib/api"
import { formatRelative, formatSnapshotShort, snapshotSortTime } from "@/lib/datetime"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import {
  PGR_GAME_ID,
  getGameCurrencyLabels,
  isMobileLegendsGame,
  resolveGameName,
} from "@/lib/gameConfig"
import { countHiddenMlItems, filterMobileLegendsItems } from "@/lib/mlFilters"
import { filterGlobalItems } from "@/lib/regionFilters"
import { fetchSellerGames, sellerStoreUrl } from "@/lib/sellers"
import { cheapestItem, sortItemsByQuantity } from "@/lib/sort"
import { DEFAULT_GAME_ID, type DiamondItem, type GameOption } from "@/types"

const OTHER = "other"

function sortSnapshots(list: SnapshotSummary[]) {
  return [...list].sort(
    (a, b) => snapshotSortTime(b.createdAt, b.label) - snapshotSortTime(a.createdAt, a.label),
  )
}

export function SellerPage() {
  const { sellerId = "" } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { sellers, loading: sellersLoading, removeSeller } = useSellers()
  const seller = sellers.find((entry) => entry.sellerId === sellerId)

  const gameId = searchParams.get("gameId") ?? DEFAULT_GAME_ID
  const snapshotParam = searchParams.get("snapshot")
  const listKey = `${sellerId}:${gameId}`

  const [games, setGames] = useState<GameOption[]>([])
  const [snapshotState, setSnapshotState] = useState<{
    key: string
    list: SnapshotSummary[]
  } | null>(null)
  const [itemState, setItemState] = useState<{ id: number; items: DiamondItem[] } | null>(null)
  const [largeFor, setLargeFor] = useState<string | null>(null)
  const [gameDialog, setGameDialog] = useState(false)
  const [historyDialog, setHistoryDialog] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)

  const scraper = useScraper(sellerId, gameId, false)
  const savedRunRef = useRef<number | null>(null)

  const snapshotsLoaded = snapshotState?.key === listKey
  const snapshots = snapshotsLoaded ? snapshotState.list : []
  const showLarge = largeFor === listKey

  const gameName = resolveGameName(
    gameId,
    games.find((game) => game.id === gameId)?.name,
  )
  const currency = getGameCurrencyLabels(gameId)
  const isMl = isMobileLegendsGame(gameId)

  useRegisterPageContext({ page: "seller", sellerId, sellerName: seller?.name, gameId, gameName })

  useEffect(() => {
    let ignore = false
    fetchSellerGames(sellerId)
      .then((list) => !ignore && setGames(list))
      .catch(() => !ignore && setGames([]))
    return () => {
      ignore = true
    }
  }, [sellerId])

  useEffect(() => {
    let ignore = false
    fetchSnapshots(sellerId, gameId)
      .then((list) => !ignore && setSnapshotState({ key: listKey, list: sortSnapshots(list) }))
      .catch(() => !ignore && setSnapshotState({ key: listKey, list: [] }))
    return () => {
      ignore = true
    }
  }, [gameId, listKey, sellerId])

  // The URL may name a past scrape; otherwise the latest one is shown.
  const viewingId =
    snapshotParam && snapshots.some((entry) => String(entry.id) === snapshotParam)
      ? Number(snapshotParam)
      : (snapshots[0]?.id ?? null)

  useEffect(() => {
    if (viewingId === null) return
    let ignore = false
    loadSnapshot(viewingId)
      .then((snapshot) => !ignore && setItemState({ id: viewingId, items: snapshot.items }))
      .catch((error) => {
        if (ignore) return
        setItemState({ id: viewingId, items: [] })
        toast.error("Could not load that scrape", {
          description: (error as Error).message,
        })
      })
    return () => {
      ignore = true
    }
  }, [viewingId])

  const items = itemState?.id === viewingId ? itemState.items : []
  const itemsLoading = viewingId !== null && itemState?.id !== viewingId
  const scraping = scraper.isRunning || scraper.isPaused

  useEffect(() => {
    if (!scraper.isComplete || scraper.scrapeRunId === 0) return
    if (savedRunRef.current === scraper.scrapeRunId) return
    savedRunRef.current = scraper.scrapeRunId

    const scraped = scraper.data
    if (scraped.length === 0) {
      toast(`No ${gameName} listings found.`)
      return
    }

    saveSnapshot(sellerId, scraped, gameId, gameName)
      .then(async () => {
        const list = await fetchSnapshots(sellerId, gameId)
        setSnapshotState({ key: listKey, list: sortSnapshots(list) })
        const params = new URLSearchParams(searchParams)
        params.delete("snapshot")
        setSearchParams(params, { replace: true })
      })
      .catch((error) => {
        toast.error("Could not save the scrape", {
          description: (error as Error).message,
        })
      })
  }, [
    gameId,
    gameName,
    listKey,
    scraper.data,
    scraper.isComplete,
    scraper.scrapeRunId,
    searchParams,
    sellerId,
    setSearchParams,
  ])

  const setGame = (id: string) => {
    if (id === OTHER) {
      setGameDialog(true)
      return
    }
    const params = new URLSearchParams(searchParams)
    params.set("gameId", id)
    params.delete("snapshot")
    setSearchParams(params, { replace: true })
  }

  const viewSnapshot = (id: string | null) => {
    const params = new URLSearchParams(searchParams)
    if (id) params.set("snapshot", id)
    else params.delete("snapshot")
    setSearchParams(params, { replace: true })
  }

  const removeScrape = async (id: string) => {
    setBusy(true)
    try {
      await deleteSnapshot(Number(id))
      const list = await fetchSnapshots(sellerId, gameId)
      setSnapshotState({ key: listKey, list: sortSnapshots(list) })
      if (String(viewingId) === id) viewSnapshot(null)
    } catch (error) {
      toast.error("Could not delete that scrape", {
        description: (error as Error).message,
      })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await removeSeller(sellerId)
      navigate("/sellers")
    } catch (error) {
      setBusy(false)
      setConfirmRemove(false)
      toast.error("Could not remove the seller", {
        description: (error as Error).message,
      })
    }
  }

  const hasGame = (id: string) => games.some((game) => game.id === id)
  const quickIds = [DEFAULT_GAME_ID, PGR_GAME_ID]
  const otherGames = games.filter((game) => !quickIds.includes(game.id))
  const usingOther = !quickIds.includes(gameId)
  const pills: PillOption[] = [
    ...(hasGame(DEFAULT_GAME_ID) || games.length === 0
      ? [{ id: DEFAULT_GAME_ID, label: "Mobile Legends" }]
      : []),
    ...(hasGame(PGR_GAME_ID) ? [{ id: PGR_GAME_ID, label: "PGR" }] : []),
    ...(otherGames.length > 0
      ? [{ id: OTHER, label: usingOther ? gameName : "Other…" }]
      : []),
  ]

  const globalItems = useMemo(
    () => (isMl ? filterGlobalItems(items) : items),
    [isMl, items],
  )
  const displayed = useMemo(
    () =>
      sortItemsByQuantity(
        isMl ? filterMobileLegendsItems(globalItems, showLarge) : globalItems,
      ),
    [globalItems, isMl, showLarge],
  )
  const hiddenLarge = isMl ? countHiddenMlItems(globalItems, showLarge) : 0
  const best = useMemo(() => cheapestItem(displayed), [displayed])

  const rows = useMemo<PriceRowData[]>(
    () =>
      displayed.map((item, index) => ({
        key: `${item.itemName}-${item.page}-${index}`,
        quantity: item.diamonds,
        detail: item.itemName,
        pricePerUnit: item.pricePerDiamond,
        price: item.price,
        url: item.listingUrl,
        best: item === best,
      })),
    [best, displayed],
  )

  const viewing = snapshots.find((entry) => entry.id === viewingId) ?? null
  const viewingOlder = viewing !== null && snapshots[0]?.id !== viewing.id

  if (sellersLoading) {
    return (
      <div className="pt-2">
        <ScreenTopBar back="/sellers" title="" />
      </div>
    )
  }

  if (!seller) {
    return (
      <div className="pt-2">
        <ScreenTopBar back="/sellers" title="Seller" />
        <p className="mt-8 text-center text-base text-muted-foreground">
          This seller is no longer in your list.
        </p>
      </div>
    )
  }

  let headline: ReactNode
  let line: ReactNode = null
  if (scraping) {
    headline = (
      <>
        <Spinner />
        {scraper.isPaused ? "Paused" : "Scraping…"}
      </>
    )
    line = `Page ${Math.min(scraper.currentPage, scraper.totalPages)} of ${scraper.totalPages}`
  } else if (!snapshotsLoaded || itemsLoading) {
    headline = "Loading…"
  } else if (!viewing) {
    headline = "No prices yet"
    line = `Scrape to see this seller's ${gameName} prices.`
  } else if (!best) {
    headline = "Nothing to show"
    line = `This scrape has no ${gameName} listings.`
  } else {
    headline = `${formatPpd(best.pricePerDiamond)} ${currency.perUnitLabel.toLowerCase()}`
    line = `${formatDiamonds(best.diamonds)} for ${formatEuro(best.price)} · ${displayed.length} listings`
  }

  return (
    <div className="pt-2 pb-8">
      <ScreenTopBar back="/sellers" title={seller.name} />

      {pills.length > 0 && (
        <Pills
          className="mt-3"
          options={pills}
          value={usingOther ? OTHER : gameId}
          onChange={setGame}
        />
      )}

      <div className="mt-8 space-y-1.5 text-center">
        <p className="flex items-center justify-center gap-2.5 text-2xl leading-8 font-medium">
          {headline}
        </p>
        {line && <p className="text-sm leading-5 text-muted-foreground">{line}</p>}
        {!scraping && viewing && (
          <p className="pt-1 text-xs leading-4 text-quiet">
            {viewingOlder ? (
              <>
                Showing {formatSnapshotShort(viewing.createdAt, viewing.label)} ·{" "}
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() => viewSnapshot(null)}
                >
                  Latest
                </button>
              </>
            ) : (
              `Scraped ${formatRelative(viewing.createdAt, viewing.label)}`
            )}
          </p>
        )}
      </div>

      <div className="mt-7">
        {scraping ? (
          <Button variant="outline" size="lg" className="w-full" onClick={scraper.stop}>
            Stop
          </Button>
        ) : (
          <Button size="lg" className="w-full" onClick={() => void scraper.start()}>
            Scrape now
          </Button>
        )}
      </div>

      {rows.length > 0 && (
        <div className="mt-8">
          <PriceList rows={rows} gameId={gameId} title="Prices" />
        </div>
      )}

      {hiddenLarge > 0 || (isMl && showLarge) ? (
        <div className="mt-2 flex justify-center">
          <Button
            variant="quiet"
            size="sm"
            onClick={() => setLargeFor(showLarge ? null : listKey)}
          >
            {showLarge ? "Smaller packs only" : `Show ${hiddenLarge} larger packs`}
          </Button>
        </div>
      ) : null}

      {snapshots.length > 0 && (
        <div className="mt-6">
          <Group>
            {snapshots.length >= 2 && (
              <Row
                label="Changes"
                detail="Since the previous scrape"
                to={`/seller/${sellerId}/compare?gameId=${gameId}`}
              />
            )}
            <Row
              label="Past scrapes"
              value={String(snapshots.length)}
              onClick={() => setHistoryDialog(true)}
            />
          </Group>
        </div>
      )}

      <div
        className="mt-8 flex flex-wrap justify-center gap-2"
        onMouseLeave={() => !busy && setConfirmRemove(false)}
      >
        <Button
          variant="text"
          size="sm"
          render={<a href={sellerStoreUrl(sellerId)} target="_blank" rel="noopener noreferrer" />}
        >
          Open on Kaleoz
        </Button>
        {confirmRemove ? (
          <Button variant="danger" size="sm" disabled={busy} onClick={() => void remove()}>
            Remove {seller.name}
          </Button>
        ) : (
          <Button
            variant="quiet"
            size="sm"
            disabled={scraping}
            onClick={() => setConfirmRemove(true)}
          >
            Remove seller
          </Button>
        )}
      </div>

      <OptionDialog
        open={gameDialog}
        onOpenChange={setGameDialog}
        title="Game"
        options={games.map((game) => ({ id: game.id, label: game.name }))}
        value={gameId}
        onSelect={(id) => setGame(id)}
        empty="This seller lists no games."
      />

      <OptionDialog
        open={historyDialog}
        onOpenChange={setHistoryDialog}
        title="Past scrapes"
        options={snapshots.map((entry) => ({
          id: String(entry.id),
          label: formatSnapshotShort(entry.createdAt, entry.label),
          detail: formatRelative(entry.createdAt, entry.label),
        }))}
        value={viewingId === null ? null : String(viewingId)}
        onSelect={(id) =>
          viewSnapshot(snapshots[0] && String(snapshots[0].id) === id ? null : id)
        }
        onDelete={removeScrape}
        busy={busy}
      />
    </div>
  )
}
