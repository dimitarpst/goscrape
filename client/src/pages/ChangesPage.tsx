import { useEffect, useMemo, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Group } from "@/components/Group"
import { OptionDialog, type DialogOption } from "@/components/OptionDialog"
import { Pills } from "@/components/Pills"
import { Row } from "@/components/Row"
import { ScreenTopBar } from "@/components/ScreenTopBar"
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
import { formatDiamonds, formatPpd, parseQuantity } from "@/lib/format"
import { getGameCurrencyLabels, isMobileLegendsGame, resolveGameName } from "@/lib/gameConfig"
import { filterGlobalItems } from "@/lib/regionFilters"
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
  const [picking, setPicking] = useState<"then" | "now" | null>(null)

  const thenId = searchParams.get("then") ?? ""
  const nowId = searchParams.get("now") ?? ""
  const loaded = snapshotState?.key === listKey
  const snapshots = loaded ? snapshotState.list : []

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

  const rows = useMemo(
    () => (rowState?.key === pairKey ? rowState.rows : []),
    [pairKey, rowState],
  )
  const comparing = Boolean(pairKey) && rowState?.key !== pairKey
  const summary = useMemo(() => buildComparisonSummary(rows), [rows])

  const shown = useMemo(() => {
    const list = rows.filter((row) => {
      const change = changeOf(row)
      if (filter === "cheaper") return change !== null && change < 0
      if (filter === "pricier") return change !== null && change > 0
      return true
    })
    return list.sort(
      (a, b) => parseQuantity(a.snapshot2Diamonds) - parseQuantity(b.snapshot2Diamonds),
    )
  }, [filter, rows])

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

  const find = (id: string) => snapshots.find((entry) => String(entry.id) === id)
  const thenSnapshot = find(thenId)
  const nowSnapshot = find(nowId)
  const back = `/seller/${sellerId}?gameId=${gameId}`

  if (loading) {
    return (
      <div className="pt-2">
        <ScreenTopBar back={back} title="Changes" />
      </div>
    )
  }

  return (
    <div className="pt-2 pb-8">
      <ScreenTopBar back={back} title="Changes" />

      {loaded && snapshots.length < 2 ? (
        <div className="mt-10 space-y-5 text-center">
          <p className="text-base text-muted-foreground">
            Scrape {seller?.name ?? "this seller"} twice to see what changed.
          </p>
          <Button variant="tonal" render={<Link to={back} />}>
            Back to {seller?.name ?? "seller"}
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-3">
            <Group>
              <Row
                label="Then"
                value={
                  thenSnapshot
                    ? formatSnapshotShort(thenSnapshot.createdAt, thenSnapshot.label)
                    : "…"
                }
                valueDetail={
                  thenSnapshot
                    ? formatRelative(thenSnapshot.createdAt, thenSnapshot.label)
                    : undefined
                }
                onClick={() => setPicking("then")}
              />
              <Row
                label="Now"
                value={
                  nowSnapshot ? formatSnapshotShort(nowSnapshot.createdAt, nowSnapshot.label) : "…"
                }
                valueDetail={
                  nowSnapshot ? formatRelative(nowSnapshot.createdAt, nowSnapshot.label) : undefined
                }
                onClick={() => setPicking("now")}
              />
            </Group>
          </div>

          <p className="mt-7 text-center text-sm leading-5 text-muted-foreground">
            {comparing
              ? "Comparing…"
              : rows.length === 0
                ? "No matching packs between these two scrapes."
                : `${summary.ppdImproved} cheaper · ${summary.ppdWorse} pricier · ${summary.ppdSame} unchanged`}
          </p>

          {rows.length > 0 && (
            <>
              <Pills
                className="mt-4 justify-center"
                options={FILTERS}
                value={filter}
                onChange={(id) => setFilter(id as Filter)}
              />

              <div className="mt-6">
                <Group>
                  {shown.length === 0 ? (
                    <Row
                      label={<span className="text-muted-foreground">Nothing in this group.</span>}
                      trailing="none"
                    />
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
                      return (
                        <Row
                          key={`${row.itemName}-${index}`}
                          leading={<CurrencyIcon gameId={gameId} size="md" />}
                          label={
                            <>
                              {formatDiamonds(row.snapshot2Diamonds)}{" "}
                              <span className="text-sm text-muted-foreground">
                                {currency.quantityPlural}
                              </span>
                            </>
                          }
                          detail={row.itemName}
                          value={formatPpd(row.snapshot2PPD)}
                          valueDetail={
                            <>
                              <span className={cn("font-medium", tone)}>{label}</span>
                              {change !== null && change !== 0 && (
                                <> · was {formatPpd(row.snapshot1PPD)}</>
                              )}
                            </>
                          }
                          trailing="none"
                        />
                      )
                    })
                  )}
                </Group>
              </div>
            </>
          )}
        </>
      )}

      <OptionDialog
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        title={picking === "then" ? "Then" : "Now"}
        options={options}
        value={picking === "then" ? thenId : nowId}
        onSelect={(id) => picking && pick(picking, id)}
      />
    </div>
  )
}
