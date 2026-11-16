import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { Group } from "@/components/Group"
import { Hero, type HeroChip } from "@/components/Hero"
import { OptionDialog } from "@/components/OptionDialog"
import { Pills, type PillOption } from "@/components/Pills"
import { PriceList, type PriceRowData } from "@/components/PriceList"
import { MarkUsedDialog, UsedOffersDialog, type OneTimeOffer } from "@/components/OneTime"
import { useUsedOffers } from "@/hooks/useUsedOffers"
import { Row } from "@/components/Row"
import { Screen } from "@/components/Screen"
import { ScreenTopBar } from "@/components/ScreenTopBar"
import { ListSkeleton } from "@/components/Skeleton"
import { Button } from "@/components/ui/button"
import { Check, Trash2 } from "lucide-react"
import { useRegisterPageContext } from "@/context/ChatContext"
import { useScrapeJob } from "@/hooks/useScrapeJob"
import { ScrapeProgress } from "@/components/ScrapeProgress"
import { useSellers } from "@/hooks/useSellers"
import {
  deleteSnapshot,
  fetchLatestSnapshot,
  fetchSnapshots,
  loadSnapshot,
  type SnapshotDetail,
  type SnapshotSummary,
} from "@/lib/api"
import { formatRelative, formatSnapshotShort, snapshotSortTime } from "@/lib/datetime"
import { formatDiamonds, formatEuro } from "@/lib/format"
import { useValueFormat } from "@/lib/unitMode"
import {
  PGR_GAME_ID,
  getGameCurrencyLabels,
  isMobileLegendsGame,
  resolveGameName,
} from "@/lib/gameConfig"
import { countHiddenMlItems, filterMobileLegendsItems } from "@/lib/mlFilters"
import { filterGlobalItems } from "@/lib/regionFilters"
import { fetchSellerGames, sellerStoreUrl } from "@/lib/sellers"
import { fetchCrossCompare } from "@/lib/api"
import type { CrossSellerResponse } from "@/types"
import { cheapestItem, sortItemsByQuantity } from "@/lib/sort"
import {
  DEFAULT_GAME_ID,
  ML_DEFAULT_MAX_DIAMONDS,
  ML_EXPANDED_MAX_DIAMONDS,
  type DiamondItem,
  type GameOption,
} from "@/types"
import { cn } from "@/lib/utils"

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
  const [itemState, setItemState] = useState<{
    id: number
    listKey: string
    items: DiamondItem[]
  } | null>(null)
  const [largeFor, setLargeFor] = useState<string | null>(null)
  const [gameDialog, setGameDialog] = useState(false)
  const [historyDialog, setHistoryDialog] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [market, setMarket] = useState<{ key: string; data: CrossSellerResponse | null } | null>(null)

  // Scrapes run on the server as jobs; this one follows any that's under way.
  const scrape = useScrapeJob(gameId)
  const handledRunRef = useRef(0)

  const snapshotsLoaded = snapshotState?.key === listKey
  const snapshots = useMemo(
    () => (snapshotState?.key === listKey ? snapshotState.list : []),
    [listKey, snapshotState],
  )
  const showLarge = largeFor === listKey

  const gameName = resolveGameName(
    gameId,
    games.find((game) => game.id === gameId)?.name,
  )
  const currency = getGameCurrencyLabels(gameId)
  const value = useValueFormat(gameId)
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

  // The newest scrape is fetched alongside the list, not after it, so prices
  // show one round trip sooner. Used below when the list agrees it's the one.
  const latestRef = useRef<{ key: string; promise: Promise<SnapshotDetail | null> } | null>(null)

  useEffect(() => {
    let ignore = false
    if (!snapshotParam) {
      latestRef.current = { key: listKey, promise: fetchLatestSnapshot(sellerId, gameId).catch(() => null) }
    }
    fetchSnapshots(sellerId, gameId)
      .then((list) => !ignore && setSnapshotState({ key: listKey, list: sortSnapshots(list) }))
      .catch(() => !ignore && setSnapshotState({ key: listKey, list: [] }))
    return () => {
      ignore = true
    }
    // Only on a new seller or game; picking a past scrape doesn't refetch the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, listKey, sellerId])

  // The URL may name a past scrape; otherwise the latest one is shown.
  const viewingId =
    snapshotParam && snapshots.some((entry) => String(entry.id) === snapshotParam)
      ? Number(snapshotParam)
      : (snapshots[0]?.id ?? null)

  useEffect(() => {
    if (viewingId === null) return
    let ignore = false
    const early = latestRef.current?.key === listKey ? latestRef.current.promise : null
    const pending = early
      ? early.then((latest) => (latest?.id === viewingId ? latest : loadSnapshot(viewingId)))
      : loadSnapshot(viewingId)
    pending
      .then((snapshot) => !ignore && setItemState({ id: viewingId, listKey, items: snapshot.items }))
      .catch((error) => {
        if (ignore) return
        setItemState({ id: viewingId, listKey, items: [] })
        toast.error("Could not load that scrape", {
          description: (error as Error).message,
        })
      })
    return () => {
      ignore = true
    }
  }, [listKey, viewingId])

  // One-time offers this person has used stay hidden, here and in the market below.
  const used = useUsedOffers(gameId)
  const [marking, setMarking] = useState<OneTimeOffer | null>(null)
  const [usedOpen, setUsedOpen] = useState(false)

  // The market for this game, to show what the same pack costs elsewhere.
  const marketKey = `${gameId}:${showLarge ? ML_EXPANDED_MAX_DIAMONDS : ML_DEFAULT_MAX_DIAMONDS}:${snapshots[0]?.id ?? 0}:${used.version}`
  useEffect(() => {
    let ignore = false
    fetchCrossCompare({
      gameId,
      maxDiamonds: showLarge ? ML_EXPANDED_MAX_DIAMONDS : ML_DEFAULT_MAX_DIAMONDS,
    })
      .then((data) => !ignore && setMarket({ key: marketKey, data }))
      .catch(() => !ignore && setMarket({ key: marketKey, data: null }))
    return () => {
      ignore = true
    }
  }, [gameId, marketKey, showLarge])
  const marketData = market?.key === marketKey ? market.data : null

  // Rows from the previous scrape stay on screen, quieter, until the next ones arrive.
  const items = useMemo(
    () => (itemState?.listKey === listKey ? itemState.items : []),
    [itemState, listKey],
  )
  const itemsLoading = viewingId !== null && itemState?.id !== viewingId
  const firstLoad = !snapshotsLoaded || (itemsLoading && items.length === 0)
  const scraping = scrape.active

  // The server saved the scrape itself; once one that covered this seller ends,
  // show the newest prices.
  useEffect(() => {
    const finished = scrape.finishedId
    if (finished === 0 || handledRunRef.current === finished) return
    handledRunRef.current = finished
    if (!scrape.job?.sellerIds.includes(sellerId)) return

    fetchSnapshots(sellerId, gameId)
      .then((list) => {
        setSnapshotState({ key: listKey, list: sortSnapshots(list) })
        const params = new URLSearchParams(searchParams)
        params.delete("snapshot")
        setSearchParams(params, { replace: true })
      })
      .catch((error) => {
        toast.error("Could not load the new scrape", {
          description: (error as Error).message,
        })
      })
  }, [gameId, listKey, scrape.finishedId, scrape.job, searchParams, sellerId, setSearchParams])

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

  const globalItems = useMemo(() => {
    const unused = items.filter((item) => !item.oneTimeTier || !used.usedTiers.has(item.oneTimeTier))
    return isMl ? filterGlobalItems(unused) : unused
  }, [isMl, items, used.usedTiers])
  const displayed = useMemo(
    () =>
      sortItemsByQuantity(
        isMl ? filterMobileLegendsItems(globalItems, showLarge) : globalItems,
      ),
    [globalItems, isMl, showLarge],
  )
  const hiddenLarge = isMl ? countHiddenMlItems(globalItems, showLarge) : 0
  const best = useMemo(() => cheapestItem(displayed), [displayed])

  const rows = useMemo<PriceRowData[]>(() => {
    const names = Object.fromEntries(
      (marketData?.sellers ?? []).map((seller) => [seller.sellerId, seller.sellerName]),
    )
    const byQuantity = new Map((marketData?.rows ?? []).map((row) => [row.quantity, row]))
    const compare = (marketData?.sellers.length ?? 0) > 1
    return displayed.map((item, index) => {
      const row = byQuantity.get(item.diamonds)
      const mine = row?.bySeller[sellerId]
      const others = row
        ? Object.entries(row.bySeller)
            .filter(([id, listing]) => id !== sellerId && listing)
            .map(([id, listing]) => ({ sellerId: id, name: names[id] ?? id, price: listing!.price }))
            .sort((a, b) => Number.parseFloat(a.price) - Number.parseFloat(b.price))
        : []
      const cheapest =
        row !== undefined &&
        row.bestSellerId === sellerId &&
        mine?.pricePerUnit === item.pricePerDiamond
      return {
        key: `${item.itemName}-${item.page}-${index}`,
        quantity: item.diamonds,
        imageUrl: item.imageUrl,
        detail: item.itemName,
        others: compare ? others : undefined,
        pricePerUnit: item.pricePerDiamond,
        price: item.price,
        url: item.listingUrl,
        best: compare ? cheapest : item === best,
        oneTime: item.oneTimeTier
          ? { tier: item.oneTimeTier, itemName: item.itemName, sellerName: seller?.name ?? null }
          : undefined,
      }
    })
  }, [best, displayed, marketData, seller?.name, sellerId])

  const viewing = snapshots.find((entry) => entry.id === viewingId) ?? null
  const viewingOlder = viewing !== null && snapshots[0]?.id !== viewing.id

  if (sellersLoading) {
    return (
      <Screen
        aside={
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back="/sellers" title="" />
          </div>
        }
      >
        {null}
      </Screen>
    )
  }

  if (!seller) {
    return (
      <Screen
        aside={
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back="/sellers" title="Seller" />
          </div>
        }
      >
        <p className="mt-8 text-center text-base text-muted-foreground lg:mt-14">
          This seller is no longer in your list.
        </p>
      </Screen>
    )
  }

  let title: ReactNode
  let status: ReactNode = null
  let line: ReactNode = null
  let chip: HeroChip | null = null
  if (firstLoad) {
    title = ""
  } else if (!viewing) {
    title = "No prices yet"
    line = `Scrape to see this seller's ${gameName} prices.`
  } else if (!best) {
    title = "Nothing to show"
    line = `This scrape has no ${gameName} listings.`
  } else {
    title = `${formatDiamonds(best.diamonds)} ${currency.quantityPlural}`
    status = formatEuro(best.price)
    line = `Best value · ${value.format(best.pricePerDiamond)} ${value.unitLong}`
    chip = viewingOlder
      ? {
          value: formatSnapshotShort(viewing.createdAt, viewing.label),
          label: (
            <button type="button" className="text-primary" onClick={() => viewSnapshot(null)}>
              Back to latest
            </button>
          ),
        }
      : {
          value: `${displayed.length} listings`,
          label: `scraped ${formatRelative(viewing.createdAt, viewing.label)}`,
        }
  }

  const changesRow = snapshots.length >= 2 && (
    <Row
      label="Changes"
      detail="Since the previous scrape"
      to={`/seller/${sellerId}/compare?gameId=${gameId}`}
    />
  )

  const largeToggle = (hiddenLarge > 0 || (isMl && showLarge)) && (
    <Button variant="quiet" size="sm" onClick={() => setLargeFor(showLarge ? null : listKey)}>
      {showLarge ? "Smaller packs only" : `Show ${hiddenLarge} larger packs`}
    </Button>
  )

  const usedButton = used.offers.length > 0 && (
    <Button variant="quiet" size="sm" onClick={() => setUsedOpen(true)}>
      Used offers · {used.offers.length}
    </Button>
  )

  const historyCard = snapshots.length > 0 && (
    <Group
      title="Past scrapes"
      scroll
      className="hidden lg:flex lg:max-h-80 lg:flex-none"
    >
      <div onMouseLeave={() => setConfirmDelete(null)}>
        {snapshots.map((entry) => {
          const id = String(entry.id)
          const selected = entry.id === viewingId
          return (
            <Row
              key={entry.id}
              label={formatSnapshotShort(entry.createdAt, entry.label)}
              detail={formatRelative(entry.createdAt, entry.label)}
              onClick={() => viewSnapshot(snapshots[0]?.id === entry.id ? null : id)}
              className={cn(selected && "bg-foreground/5")}
              trailing={
                <span className="flex items-center gap-1">
                  {selected && <Check className="size-5 text-primary" strokeWidth={2} />}
                  {confirmDelete === id ? (
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation()
                        setConfirmDelete(null)
                        void removeScrape(id)
                      }}
                    >
                      Delete
                    </Button>
                  ) : (
                    <Button
                      variant="quiet"
                      size="icon-sm"
                      aria-label="Delete"
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation()
                        setConfirmDelete(id)
                      }}
                    >
                      <Trash2 strokeWidth={1.75} />
                    </Button>
                  )}
                </span>
              }
            />
          )
        })}
      </div>
    </Group>
  )

  const links = (
    <div
      className="flex flex-wrap justify-center gap-2"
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
  )

  return (
    <Screen
      aside={
        <>
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back="/sellers" title={seller.name} />
          </div>

          {pills.length > 0 && (
            <Pills
              className="mt-3"
              options={pills}
              value={usingOther ? OTHER : gameId}
              onChange={setGame}
            />
          )}

          {scrape.job ? (
            <ScrapeProgress
              className="mt-8 lg:mt-auto"
              job={scrape.job}
              percent={scrape.percent}
              onStop={() => void scrape.stop()}
              onDismiss={scrape.dismiss}
            />
          ) : (
            <Hero
              className="mt-10 lg:mt-auto"
              gameId={gameId}
              title={title}
              status={status}
              line={line}
              chip={chip}
              loading={firstLoad}
            />
          )}

          <div className="mt-7">
            {/* While a scrape runs, its panel above has the Stop button. */}
            {!scraping && (
              <Button
                size="lg"
                className="w-full"
                disabled={scrape.starting}
                onClick={() => void scrape.start([sellerId])}
              >
                {scrape.starting ? "Starting…" : "Scrape now"}
              </Button>
            )}
          </div>

          {changesRow && (
            <div className="mt-6 hidden lg:block">
              <Group>{changesRow}</Group>
            </div>
          )}
          <div className="mt-auto hidden pt-8 lg:block">{links}</div>
        </>
      }
    >
      {firstLoad ? (
        <ListSkeleton title="Prices" scroll className="mt-8 lg:mt-0" />
      ) : (
        rows.length > 0 && (
          <PriceList
            rows={rows}
            gameId={gameId}
            title="Prices"
            action={
              largeToggle || usedButton ? (
                <span className="hidden lg:inline-flex">
                  {usedButton}
                  {largeToggle}
                </span>
              ) : null
            }
            onOneTime={setMarking}
            scroll
            paneToggle
            othersLoading={market?.key !== marketKey}
            className={cn("mt-8 lg:mt-0", itemsLoading && "stale")}
          />
        )
      )}

      {(largeToggle || usedButton) && (
        <div className="mt-2 flex justify-center gap-1 lg:hidden">
          {largeToggle}
          {usedButton}
        </div>
      )}

      {historyCard}

      {snapshots.length > 0 && (
        <div className="mt-6 lg:hidden">
          <Group>
            {changesRow}
            <Row
              label="Past scrapes"
              value={String(snapshots.length)}
              onClick={() => setHistoryDialog(true)}
            />
          </Group>
        </div>
      )}
      <div className="py-8 lg:hidden">{links}</div>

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
    </Screen>
  )
}
