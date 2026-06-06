import { useEffect, useMemo, useState } from "react"
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleDollarSign,
  Gamepad2,
  GitCompareArrows,
  History,
  Minus,
  Package,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { SnapshotPicker } from "@/components/SnapshotPicker"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useSellers } from "@/hooks/useSellers"
import { fetchSnapshots, loadSnapshot, type SnapshotSummary } from "@/lib/api"
import {
  buildComparison,
  buildComparisonSummary,
  getBuyerChangeClass,
  getBuyerChangeLabel,
  getComparisonKey,
  parseChangePercent,
  type BuyerMetric,
} from "@/lib/comparison"
import { snapshotSortTime } from "@/lib/datetime"
import {
  getGameCurrencyLabels,
  isMobileLegendsGame,
  resolveGameName,
} from "@/lib/gameConfig"
import { filterGlobalItems } from "@/lib/regionFilters"
import { formatDiamonds, formatEuro, formatPpd } from "@/lib/format"
import { DEFAULT_GAME_ID, type ComparisonRow } from "@/types"

type CompareFilter = "all" | "better" | "worse" | "same"

function ChangeIcon({ metric, change }: { metric: BuyerMetric; change: string }) {
  const num = parseChangePercent(change)
  if (num === null || num === 0) {
    return <Minus className="size-4 text-muted-foreground" />
  }

  const improved = metric === "diamonds" ? num > 0 : num < 0
  return improved ? (
    <ArrowDown className="size-4 text-emerald-400" />
  ) : (
    <ArrowUp className="size-4 text-destructive" />
  )
}

function SnapshotPanel({
  title,
  diamonds,
  price,
  ppd,
  perUnitLabel,
  gameId,
}: {
  title: string
  diamonds: string
  price: string
  ppd: string
  perUnitLabel: string
  gameId: string
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-muted/25 p-4">
      <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
        {title}
      </p>
      <div className="mt-3 space-y-3">
        <div className="flex items-center gap-3">
          <CurrencyIcon gameId={gameId} size="xl" />
          <span className="font-display text-2xl font-bold">
            {formatDiamonds(diamonds)}
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Wallet className="size-3.5 text-muted-foreground" />
          <span className="text-muted-foreground">True</span>
          <span className="font-semibold">{formatEuro(price)}</span>
        </div>
        <div className="flex items-center gap-2">
          <CircleDollarSign className="size-3.5 text-primary/80" />
          <span className="font-display text-lg font-bold text-primary">
            {formatPpd(ppd)}
          </span>
          <span className="text-xs text-muted-foreground">
            {perUnitLabel.replace(/^Per /i, "/ ")}
          </span>
        </div>
      </div>
    </div>
  )
}

function CompareCard({
  row,
  gameId,
}: {
  row: ComparisonRow
  gameId: string
}) {
  const currency = getGameCurrencyLabels(gameId)
  const ppdClass = getBuyerChangeClass("ppd", row.ppdChange)
  const unitSingular = currency.quantityLabel.toLowerCase()
  const unitPlural = currency.quantityPlural.toLowerCase()
  const ppdLabel = getBuyerChangeLabel(
    "ppd",
    row.ppdChange,
    unitSingular,
    unitPlural,
  )

  return (
    <article className="diamond-card rounded-3xl border border-border/70 bg-card/70 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="flex items-start gap-2 text-base font-medium leading-snug">
          <Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span>{row.itemName}</span>
        </h3>
        <Badge
          variant="outline"
          className={`gap-1.5 border-transparent bg-muted/50 ${ppdClass}`}
        >
          <ChangeIcon metric="ppd" change={row.ppdChange} />
          {ppdLabel}
        </Badge>
      </div>

      <div className="mt-5 rounded-2xl bg-muted/35 px-4 py-4">
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          {currency.perUnitLabel.replace(/^Per /i, "€/")} shift
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="font-display text-2xl font-bold text-muted-foreground">
            {formatPpd(row.snapshot1PPD)}
          </span>
          <ArrowRight className="size-5 text-primary/70" />
          <span className="font-display text-3xl font-bold text-primary">
            {formatPpd(row.snapshot2PPD)}
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <SnapshotPanel
          title="Then"
          diamonds={row.snapshot1Diamonds}
          price={row.snapshot1Price}
          ppd={row.snapshot1PPD}
          perUnitLabel={currency.perUnitLabel}
          gameId={gameId}
        />
        <SnapshotPanel
          title="Now"
          diamonds={row.snapshot2Diamonds}
          price={row.snapshot2Price}
          ppd={row.snapshot2PPD}
          perUnitLabel={currency.perUnitLabel}
          gameId={gameId}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-4 border-t border-border/60 pt-4 text-sm">
        <span className={getBuyerChangeClass("price", row.priceChange)}>
          Total: {getBuyerChangeLabel("price", row.priceChange)}
        </span>
        <span className={getBuyerChangeClass("diamonds", row.diamondsChange)}>
          {currency.quantityLabel}:{" "}
          {getBuyerChangeLabel(
            "diamonds",
            row.diamondsChange,
            unitSingular,
            unitPlural,
          )}
        </span>
      </div>
    </article>
  )
}

export function ComparePage() {
  const { sellerId = "" } = useParams()
  const [searchParams] = useSearchParams()
  const gameId = searchParams.get("gameId") ?? DEFAULT_GAME_ID
  const { sellers, loading } = useSellers()
  const seller = sellers.find((entry) => entry.sellerId === sellerId)
  const currency = getGameCurrencyLabels(gameId)
  const gameName = resolveGameName(gameId)

  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([])
  const [thenKey, setThenKey] = useState("")
  const [nowKey, setNowKey] = useState("")
  const [rows, setRows] = useState<ComparisonRow[]>([])
  const [comparing, setComparing] = useState(false)
  const [filter, setFilter] = useState<CompareFilter>("all")
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!sellerId) return

    fetchSnapshots(sellerId, gameId)
      .then((stored) => {
        const sorted = [...stored].sort(
          (a, b) =>
            snapshotSortTime(b.createdAt, b.label) -
            snapshotSortTime(a.createdAt, a.label),
        )
        setSnapshots(sorted)

        const queryThen = searchParams.get("then")
        const queryNow = searchParams.get("now")
        const defaultNow = String(sorted[0]?.id ?? "")
        const defaultThen = String(sorted[1]?.id ?? sorted[0]?.id ?? "")

        setThenKey(
          queryThen && sorted.some((s) => String(s.id) === queryThen)
            ? queryThen
            : defaultThen,
        )
        setNowKey(
          queryNow && sorted.some((s) => String(s.id) === queryNow)
            ? queryNow
            : defaultNow,
        )
      })
      .catch(console.error)
      .finally(() => setLoaded(true))
  }, [gameId, searchParams, sellerId])

  useEffect(() => {
    if (!thenKey || !nowKey || thenKey === nowKey) {
      setRows([])
      return
    }

    setComparing(true)
    Promise.all([loadSnapshot(Number(thenKey)), loadSnapshot(Number(nowKey))])
      .then(([thenSnapshot, nowSnapshot]) => {
        const prepareItems = (items: typeof thenSnapshot.items) =>
          isMobileLegendsGame(gameId) ? filterGlobalItems(items) : items

        setRows(
          buildComparison(
            prepareItems(thenSnapshot.items),
            prepareItems(nowSnapshot.items),
            gameId,
          ),
        )
      })
      .catch(console.error)
      .finally(() => setComparing(false))
  }, [gameId, thenKey, nowKey])

  const summary = useMemo(() => buildComparisonSummary(rows), [rows])

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      const change = parseChangePercent(row.ppdChange)
      if (change === null) return filter === "all"
      if (filter === "better") return change < 0
      if (filter === "worse") return change > 0
      if (filter === "same") return change === 0
      return true
    })
  }, [rows, filter])

  if (loading) {
    return (
      <div className="py-24 text-center">
        <p className="font-mono text-sm tracking-widest text-muted-foreground uppercase">
          Loading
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
    <div className="min-w-0 space-y-8 overflow-x-hidden">
      <div className="space-y-4">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 gap-2 text-muted-foreground"
          render={<Link to={`/seller/${sellerId}?gameId=${gameId}`} />}
        >
          <ArrowLeft className="size-4" />
          Back to {seller.name}
        </Button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 font-mono text-xs tracking-[0.3em] text-primary uppercase">
              <GitCompareArrows className="size-4" />
              Price tracker
            </p>
            <h1 className="font-display mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
              Compare deals
            </h1>
            <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
              See what got cheaper or pricier per {currency.quantityPlural} between
              two scrapes for {gameName}. Lower{" "}
              {currency.perUnitLabel.replace(/^Per /i, "€/")} means a better buy.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary" className="gap-1.5 px-3 py-1.5">
              <Gamepad2 className="size-3.5" />
              {gameName}
            </Badge>
            <Badge variant="secondary" className="gap-1.5 px-3 py-1.5">
              <History className="size-3.5" />
              {snapshots.length} snapshot{snapshots.length === 1 ? "" : "s"}
            </Badge>
          </div>
        </div>
      </div>

      {snapshots.length < 2 ? (
        <div className="empty-stage rounded-3xl border border-dashed border-border/80 px-6 py-20 text-center">
          <History className="mx-auto size-10 text-primary/70" />
          <h3 className="font-display mt-4 text-2xl font-bold">
            Need at least two scrapes
          </h3>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">
            Run the scraper twice on different days and comparisons will show up
            here automatically.
          </p>
          <Button
            className="mt-6"
            render={<Link to={`/seller/${sellerId}?gameId=${gameId}`} />}
          >
            Go scrape
          </Button>
        </div>
      ) : (
        <>
          <SnapshotPicker
            snapshots={snapshots}
            thenId={thenKey}
            nowId={nowKey}
            onThenChange={setThenKey}
            onNowChange={setNowKey}
          />

          {thenKey === nowKey ? (
            <p className="text-center text-muted-foreground">
              Pick two different snapshots to compare.
            </p>
          ) : comparing ? (
            <p className="text-center font-mono text-sm tracking-widest text-muted-foreground uppercase">
              Comparing…
            </p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-3xl border border-emerald-500/25 bg-emerald-500/5 p-5">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <TrendingDown className="size-5" />
                    <span className="font-mono text-xs tracking-widest uppercase">
                      Cheaper
                    </span>
                  </div>
                  <p className="font-display mt-2 text-4xl font-bold">
                    {summary.ppdImproved}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    listings improved {currency.perUnitLabel.replace(/^Per /i, "€/")}
                  </p>
                </div>

                <div className="rounded-3xl border border-destructive/25 bg-destructive/5 p-5">
                  <div className="flex items-center gap-2 text-destructive">
                    <TrendingUp className="size-5" />
                    <span className="font-mono text-xs tracking-widest uppercase">
                      Pricier
                    </span>
                  </div>
                  <p className="font-display mt-2 text-4xl font-bold">
                    {summary.ppdWorse}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    listings got worse {currency.perUnitLabel.replace(/^Per /i, "€/")}
                  </p>
                </div>

                <div className="rounded-3xl border border-border/70 bg-muted/20 p-5">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <CircleDollarSign className="size-5" />
                    <span className="font-mono text-xs tracking-widest uppercase">
                      Average shift
                    </span>
                  </div>
                  <p className="font-display mt-2 text-4xl font-bold">
                    {summary.avgPpdChange === null
                      ? "—"
                      : `${summary.avgPpdChange > 0 ? "+" : ""}${summary.avgPpdChange.toFixed(2)}%`}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    avg {currency.perUnitLabel.replace(/^Per /i, "€/")} across{" "}
                    {summary.total} matched listings
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["all", "All"],
                    ["better", "Got cheaper"],
                    ["worse", "Got pricier"],
                    ["same", "Unchanged"],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={filter === key ? "default" : "outline"}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              {filteredRows.length === 0 ? (
                <p className="py-12 text-center text-muted-foreground">
                  No listings match this filter.
                </p>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {filteredRows.map((row) => (
                    <CompareCard
                      key={getComparisonKey(
                        {
                          itemName: row.itemName,
                          diamonds: row.snapshot2Diamonds,
                          listedPrice: row.snapshot2Price,
                          serviceFee: "0",
                          price: row.snapshot2Price,
                          pricePerDiamond: row.snapshot2PPD,
                          page: 0,
                        },
                        gameId,
                      )}
                      row={row}
                      gameId={gameId}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {!loaded && (
        <p className="text-center text-muted-foreground">Loading history…</p>
      )}
    </div>
  )
}
