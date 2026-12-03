import { useEffect, useMemo, useState } from "react"
import { ArrowUpRight } from "lucide-react"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { Thumb } from "@/components/Thumb"
import { PerUnit, Quantity } from "@/components/Units"
import { UnitSwitch } from "@/components/UnitSwitch"
import { Group } from "@/components/Group"
import { Hero, type HeroChip } from "@/components/Hero"
import { OptionDialog, type DialogOption } from "@/components/OptionDialog"
import { Pills } from "@/components/Pills"
import { Row } from "@/components/Row"
import { PaneToggle, Screen } from "@/components/Screen"
import { ListSkeleton } from "@/components/Skeleton"
import { ScreenTopBar } from "@/components/ScreenTopBar"
import { SortHeader } from "@/components/SortHeader"
import { Button } from "@/components/ui/button"
import { useRegisterPageContext } from "@/context/ChatContext"
import { useSellers } from "@/hooks/useSellers"
import { fetchSnapshots, loadSnapshot, type SnapshotSummary } from "@/lib/api"
import {
  buildComparison,
  buildComparisonSummary,
  parseChangePercent,
} from "@/lib/comparison"
import { formatRelative, formatSnapshotShort, snapshotSortTime } from "@/lib/datetime"
import { formatEuro, parseQuantity } from "@/lib/format"
import { getGameCurrencyLabels, isMobileLegendsGame, resolveGameName } from "@/lib/gameConfig"
import { filterGlobalItems } from "@/lib/regionFilters"
import { compareNumbers, nextSort, type SortState } from "@/lib/sort"
import { DEFAULT_GAME_ID, type ComparisonRow } from "@/types"
import { cn } from "@/lib/utils"

type Filter = "all" | "cheaper" | "pricier"

const FILTERS = [
  { id: "all", label: "All" },
  { id: "cheaper", label: "Cheaper" },
  { id: "pricier", label: "Pricier" },
]

function changeOf(row: ComparisonRow) {
  return parseChangePercent(row.ppdChange)
}

function euro(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isNaN(parsed) ? null : parsed
}

const PACK: SortState = { key: "pack", dir: "asc" }

export function ChangesPage() {
  const { sellerId = "" } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const gameId = searchParams.get("gameId") ?? DEFAULT_GAME_ID
  const { sellers, loading } = useSellers()
  const seller = sellers.find((entry) => entry.sellerId === sellerId)
  const currency = getGameCurrencyLabels(gameId)
  const gameName = resolveGameName(gameId)
  const listKey = `${sellerId}:${gameId}`

  const [snapshotState, setSnapshotState] = useState<{
    key: string
    list: SnapshotSummary[]
  } | null>(null)
  const [rowState, setRowState] = useState<{ key: string; rows: ComparisonRow[] } | null>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [sort, setSort] = useState<SortState>(PACK)
  const [picking, setPicking] = useState<"then" | "now" | null>(null)

  const thenId = searchParams.get("then") ?? ""
  const nowId = searchParams.get("now") ?? ""
  const loaded = snapshotState?.key === listKey
  const snapshots = useMemo(
    () => (snapshotState?.key === listKey ? snapshotState.list : []),
    [listKey, snapshotState],
  )

  useRegisterPageContext({ page: "compare", sellerId, sellerName: seller?.name, gameId, gameName })

  useEffect(() => {
    let ignore = false
    fetchSnapshots(sellerId, gameId)
      .then((stored) => {
        if (ignore) return
        const list = [...stored].sort(
          (a, b) => snapshotSortTime(b.createdAt, b.label) - snapshotSortTime(a.createdAt, a.label),
        )
        setSnapshotState({ key: listKey, list })
      })
      .catch(() => !ignore && setSnapshotState({ key: listKey, list: [] }))
    return () => {
      ignore = true
    }
  }, [gameId, listKey, sellerId])

  // Default to the two most recent scrapes when the URL does not name a pair.
  useEffect(() => {
    if (!loaded || snapshots.length < 2) return
    const has = (id: string) => snapshots.some((entry) => String(entry.id) === id)
    if (has(thenId) && has(nowId) && thenId !== nowId) return
    const params = new URLSearchParams(searchParams)
    params.set("now", String(snapshots[0].id))
    params.set("then", String(snapshots[1].id))
    setSearchParams(params, { replace: true })
  }, [loaded, nowId, searchParams, setSearchParams, snapshots, thenId])

  const pairKey = thenId && nowId && thenId !== nowId ? `${thenId}:${nowId}` : ""

  useEffect(() => {
    if (!pairKey) return
    let ignore = false
    Promise.all([loadSnapshot(Number(thenId)), loadSnapshot(Number(nowId))])
      .then(([thenSnapshot, nowSnapshot]) => {
        if (ignore) return
        const prepare = (items: typeof thenSnapshot.items) =>
          isMobileLegendsGame(gameId) ? filterGlobalItems(items) : items
        setRowState({
          key: pairKey,
          rows: buildComparison(prepare(thenSnapshot.items), prepare(nowSnapshot.items), gameId),
        })
      })
      .catch(() => !ignore && setRowState({ key: pairKey, rows: [] }))
    return () => {
      ignore = true
    }
  }, [gameId, nowId, pairKey, thenId])

  // The previous comparison stays on screen, quieter, while the next pair loads.
  const rows = useMemo(() => rowState?.rows ?? [], [rowState])
  const comparing = Boolean(pairKey) && rowState?.key !== pairKey
  const firstLoad = !loaded || (comparing && rows.length === 0)
  const summary = useMemo(() => buildComparisonSummary(rows), [rows])

  const shown = useMemo(() => {
    const list = rows.filter((row) => {
      const change = changeOf(row)
      if (filter === "cheaper") return change !== null && change < 0
      if (filter === "pricier") return change !== null && change > 0
      return true
    })
    const quantity = (row: ComparisonRow) => parseQuantity(row.snapshot2Diamonds)
    const byPack = (a: ComparisonRow, b: ComparisonRow) => compareNumbers("asc", quantity(a), quantity(b))
    return list.sort((a, b) => {
      switch (sort.key) {
        case "then":
          return compareNumbers(sort.dir, euro(a.snapshot1Price), euro(b.snapshot1Price)) || byPack(a, b)
        case "now":
          return compareNumbers(sort.dir, euro(a.snapshot2Price), euro(b.snapshot2Price)) || byPack(a, b)
        case "change":
          return compareNumbers(sort.dir, changeOf(a), changeOf(b)) || byPack(a, b)
        default:
          return compareNumbers(sort.dir, quantity(a), quantity(b))
      }
    })
  }, [filter, rows, sort])

  const header = (key: string, label: string, align: "left" | "right" = "left") => (
    <SortHeader
      label={label}
      active={sort.key === key}
      dir={sort.key === key ? sort.dir : "asc"}
      onClick={() => setSort(nextSort(sort, key))}
      align={align}
    />
  )

  const pick = (slot: "then" | "now", id: string) => {
    const params = new URLSearchParams(searchParams)
    params.set(slot, id)
    setSearchParams(params, { replace: true })
  }

  const options: DialogOption[] = snapshots.map((entry) => ({
    id: String(entry.id),
    label: formatSnapshotShort(entry.createdAt, entry.label),
    detail: formatRelative(entry.createdAt, entry.label),
  }))

  const back = `/seller/${sellerId}?gameId=${gameId}`
  const tooFew = loaded && snapshots.length < 2

  const find = (id: string) => snapshots.find((entry) => String(entry.id) === id)
  const thenSnapshot = find(thenId)
  const nowSnapshot = find(nowId)

  const avg = summary.avgPpdChange
  const hasRows = rows.length > 0 && avg !== null
  const heroTitle = firstLoad
    ? ""
    : tooFew
      ? "Nothing yet"
      : rows.length === 0
        ? "No matches"
        : `${avg !== null && avg > 0 ? "+" : avg !== null && avg < 0 ? "−" : ""}${Math.abs(avg ?? 0).toFixed(1)}%`
  const heroStatus = hasRows
    ? avg < 0
      ? "Cheaper than before"
      : avg > 0
        ? "Pricier than before"
        : "About the same"
    : null
  const heroTone = hasRows && avg > 0 ? "error" : hasRows && avg === 0 ? "muted" : "primary"
  const heroLine = tooFew
    ? `Scrape ${seller?.name ?? "this seller"} twice to see what changed.`
    : rows.length > 0
      ? `${currency.perUnitLabel} on average · ${rows.length} packs since ${thenSnapshot ? formatSnapshotShort(thenSnapshot.createdAt, thenSnapshot.label) : "then"}`
      : firstLoad
        ? null
        : "These two scrapes share no pack sizes."
  const heroChip: HeroChip | null =
    rows.length > 0
      ? {
          value: `${summary.ppdImproved} cheaper`,
          label: `${summary.ppdWorse} pricier · ${summary.ppdSame} same`,
        }
      : null

  const pickers = !tooFew && (
    <Group>
      <Row
        label="Then"
        value={
          thenSnapshot ? formatSnapshotShort(thenSnapshot.createdAt, thenSnapshot.label) : "…"
        }
        valueDetail={
          thenSnapshot ? formatRelative(thenSnapshot.createdAt, thenSnapshot.label) : undefined
        }
        onClick={() => setPicking("then")}
      />
      <Row
        label="Now"
        value={nowSnapshot ? formatSnapshotShort(nowSnapshot.createdAt, nowSnapshot.label) : "…"}
        valueDetail={
          nowSnapshot ? formatRelative(nowSnapshot.createdAt, nowSnapshot.label) : undefined
        }
        onClick={() => setPicking("now")}
      />
    </Group>
  )

  return (
    <Screen
      aside={
        <>
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back={back} title="Changes" />
          </div>
          {pickers && <div className="mt-3">{pickers}</div>}
          {!loading && (
            <Hero
              className="mt-10 lg:mt-auto"
              gameId={gameId}
              title={heroTitle}
              status={heroStatus}
              tone={heroTone}
              line={heroLine}
              chip={heroChip}
              busy={comparing && !firstLoad}
              loading={firstLoad}
            />
          )}
          {tooFew && (
            <div className="mt-6 flex justify-center">
              <Button variant="tonal" render={<Link to={back} />}>
                Back to {seller?.name ?? "seller"}
              </Button>
            </div>
          )}
          {rows.length > 0 && (
            <Pills
              className="mt-7 justify-center"
              options={FILTERS}
              value={filter}
              onChange={(id) => setFilter(id as Filter)}
            />
          )}
        </>
      }
    >
      {firstLoad && !tooFew && (
        <div className="mt-6 flex flex-col pb-8 lg:mt-0 lg:min-h-0 lg:flex-1 lg:pb-0">
          <ListSkeleton title="By pack" scroll />
        </div>
      )}

      {rows.length > 0 && (
        <div
          className={cn(
            "mt-6 flex flex-col pb-8 lg:mt-0 lg:min-h-0 lg:flex-1 lg:pb-0",
            comparing && "stale",
          )}
        >
          <Group title="By pack" leading={<PaneToggle />} action={<UnitSwitch gameId={gameId} />} scroll>
            <div className="hidden items-center gap-4 px-3 pb-2 lg:flex">
              <span className="w-12 shrink-0" />
              <span className="w-28 shrink-0">{header("pack", "Pack")}</span>
              <span className="min-w-0 flex-1 text-xs font-medium tracking-wide text-quiet uppercase">
                Listing
              </span>
              <span className="flex w-28 shrink-0 justify-end">{header("then", "Then", "right")}</span>
              <span className="flex w-28 shrink-0 justify-end">{header("now", "Now", "right")}</span>
              <span className="flex w-20 shrink-0 justify-end">{header("change", "Change", "right")}</span>
              <span className="w-5 shrink-0" />
            </div>
            {shown.length === 0 ? (
              <p className="px-3 py-3 text-base text-muted-foreground">Nothing in this group.</p>
            ) : (
              shown.map((row, index) => {
                const change = changeOf(row)
                const tone =
                  change === null || change === 0
                    ? "text-muted-foreground"
                    : change < 0
                      ? "text-primary"
                      : "text-error"
                const label =
                  change === null
                    ? "no data"
                    : change === 0
                      ? "same"
                      : `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}%`
                // A row opens the newer scrape's Kaleoz listing, like on the seller page.
                const Tag = row.listingUrl ? "a" : "div"
                return (
                  <Tag
                    key={`${row.itemName}-${index}`}
                    {...(row.listingUrl
                      ? { href: row.listingUrl, target: "_blank", rel: "noopener noreferrer" }
                      : {})}
                    className={cn(
                      // concentric with Group: 28 − 12 (its p-5 less the body's -mx-2)
                      "flex items-center gap-3 rounded-[16px] px-3 py-2.5 transition-colors duration-150 lg:gap-4 lg:py-3",
                      row.listingUrl && "hover:bg-foreground/8",
                    )}
                  >
                    <Thumb src={row.imageUrl} gameId={gameId} className="lg:size-12" />
                    <span className="min-w-0 flex-1 lg:w-28 lg:flex-none">
                      <Quantity
                        value={row.snapshot2Diamonds}
                        gameId={gameId}
                        className="max-w-full text-base leading-6 lg:text-lg lg:leading-7"
                      />
                      <span className="block truncate text-sm leading-5 text-muted-foreground lg:hidden">
                        {row.itemName}
                      </span>
                    </span>
                    <span className="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground lg:block">
                      {row.itemName}
                    </span>
                    <span className="tabular hidden w-28 shrink-0 text-right text-muted-foreground lg:block">
                      <span className="block text-base leading-6">{formatEuro(row.snapshot1Price)}</span>
                      <PerUnit
                        pricePerUnit={row.snapshot1PPD}
                        gameId={gameId}
                        className="justify-end text-sm leading-5 text-quiet"
                      />
                    </span>
                    <span className="tabular shrink-0 text-right lg:w-28">
                      <span className="block text-base leading-6 font-medium lg:text-lg lg:leading-7">
                        {formatEuro(row.snapshot2Price)}
                      </span>
                      <PerUnit
                        pricePerUnit={row.snapshot2PPD}
                        gameId={gameId}
                        className="flex justify-end text-xs leading-4 text-muted-foreground lg:text-sm lg:leading-5"
                      />
                      <span className="block text-xs leading-4 text-muted-foreground lg:hidden">
                        was {formatEuro(row.snapshot1Price)}
                      </span>
                    </span>
                    <span className={cn("tabular w-14 shrink-0 text-right text-sm font-medium lg:w-20 lg:text-base", tone)}>
                      {label}
                    </span>
                    {row.listingUrl ? (
                      <ArrowUpRight className="size-5 shrink-0 text-quiet" strokeWidth={1.75} />
                    ) : (
                      <span className="hidden w-5 shrink-0 lg:block" />
                    )}
                  </Tag>
                )
              })
            )}
          </Group>
        </div>
      )}

      <OptionDialog
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        title={picking === "then" ? "Then" : "Now"}
        options={options}
        value={picking === "then" ? thenId : nowId}
        onSelect={(id) => picking && pick(picking, id)}
      />
    </Screen>
  )
}
