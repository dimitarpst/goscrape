import { useMemo, useState } from "react"
import {
  ArrowDownAZ,
  ArrowDownUp,
  CircleDollarSign,
  Layers,
  Package,
  Percent,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { OpenListingButton } from "@/components/OpenListingButton"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import { DEFAULT_GAME_ID } from "@/types"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import {
  formatDiamonds,
  formatEuro,
  formatPpd,
  parsePpd,
} from "@/lib/format"
import { getSortOptions, sortDiamondItems, type SortKey } from "@/lib/sort"
import type { DiamondItem } from "@/types"

const SORT_ICONS: Partial<Record<SortKey, LucideIcon>> = {
  "ppd-asc": TrendingDown,
  "ppd-desc": TrendingUp,
  "price-asc": Wallet,
  "price-desc": Wallet,
  "name-asc": ArrowDownAZ,
  "page-asc": Layers,
}

interface DiamondCardGridProps {
  data: DiamondItem[]
  gameId?: string
  hasHistory?: boolean
}

export function DiamondCardGrid({
  data,
  gameId = DEFAULT_GAME_ID,
  hasHistory = false,
}: DiamondCardGridProps) {
  const [sortKey, setSortKey] = useState<SortKey>("ppd-asc")
  const currency = getGameCurrencyLabels(gameId)
  const sortOptions = getSortOptions(gameId)

  const sorted = useMemo(
    () => sortDiamondItems(data, sortKey),
    [data, sortKey],
  )

  const bestPpd = useMemo(() => {
    if (data.length === 0) return null
    return [...data].sort(
      (a, b) => parsePpd(a.pricePerDiamond) - parsePpd(b.pricePerDiamond),
    )[0]?.pricePerDiamond
  }, [data])

  if (data.length === 0) {
    return (
      <div className="empty-stage rounded-3xl border border-dashed border-border/80 px-6 py-24 text-center">
        <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-2xl bg-primary/10">
          <CurrencyIcon gameId={gameId} size="hero" />
        </div>
        <h3 className="font-display text-3xl font-bold tracking-tight">
          {hasHistory ? "Pick a saved scrape" : "Ready when you are"}
        </h3>
        <p className="mx-auto mt-3 max-w-md text-lg text-muted-foreground">
          {hasHistory
            ? "Choose a snapshot above to view past deals, or hit start for a fresh scrape."
            : `Hit start and we'll pull every listing, calculate true costs, and rank the best ${currency.perUnitLabel.toLowerCase()} deals for you.`}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Package className="size-4 shrink-0 text-primary/80" />
          <span>{data.length} listings</span>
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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sorted.map((item, index) => {
          const isBest =
            sortKey === "ppd-asc" &&
            item.pricePerDiamond === bestPpd &&
            index === 0

          const hasArt = Boolean(item.imageUrl)

          return (
            <article
              key={`${item.itemName}-${item.page}-${index}`}
              className={`diamond-card animate-card-in relative overflow-hidden rounded-3xl border ${
                hasArt ? "aspect-square" : ""
              } ${
                isBest
                  ? hasArt
                    ? "border-primary/60 shadow-[0_0_48px_-12px_color-mix(in_srgb,#ff7670_55%,transparent)]"
                    : "diamond-card--best border-primary/60 shadow-[0_0_48px_-12px_color-mix(in_srgb,#ff7670_55%,transparent)]"
                  : hasArt
                    ? "border-border/50"
                    : "border-border/70 bg-card/70"
              }`}
              style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}
            >
              {hasArt && (
                <>
                  <img
                    src={item.imageUrl!}
                    alt=""
                    aria-hidden
                    className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="absolute inset-0 bg-black/72" />
                </>
              )}

              <div className="relative z-10 flex h-full flex-col p-5">
                {isBest && (
                  <div className="mb-4 flex items-center gap-2 font-mono text-xs tracking-[0.2em] text-primary uppercase">
                    <Sparkles className="size-3.5" />
                    Best deal
                  </div>
                )}

                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3">
                      <CurrencyIcon gameId={gameId} size="2xl" />
                      <span className="font-display text-4xl font-bold tracking-tight text-foreground">
                        {formatDiamonds(item.diamonds)}
                      </span>
                    </div>
                    <p className="mt-1.5 font-mono text-[10px] tracking-widest text-muted-foreground uppercase">
                      {currency.quantityLabel}
                    </p>
                  </div>
                  <Badge
                    variant="secondary"
                    className={`gap-1 font-mono ${hasArt ? "border-white/10 bg-black/35 text-foreground" : ""}`}
                  >
                    <Layers className="size-3" />
                    {item.page}
                  </Badge>
                </div>

                <div
                  className={`mt-5 rounded-2xl px-4 py-4 ${
                    hasArt
                      ? "border border-white/10 bg-black/35 backdrop-blur-sm"
                      : "bg-muted/40"
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-mono text-xs tracking-widest text-muted-foreground uppercase">
                    <CircleDollarSign className="size-3.5 text-primary/70" />
                    {currency.perUnitLabel}
                  </p>
                  <p className="metric-ppd font-display mt-1 text-3xl font-bold text-primary sm:text-4xl">
                    {formatPpd(item.pricePerDiamond)}
                  </p>
                </div>

                <h3 className="mt-4 flex items-start gap-2 line-clamp-2 text-base leading-snug font-medium text-foreground/90">
                  <Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>{item.itemName}</span>
                </h3>

                <div
                  className={`mt-auto space-y-2 border-t pt-4 text-sm ${
                    hasArt ? "border-white/10" : "border-border/60"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Wallet className="size-3.5 text-primary/80" />
                    <span className="text-muted-foreground">True cost</span>
                    <span className="ml-auto font-semibold text-foreground">
                      {formatEuro(item.price)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Tag className="size-3.5" />
                    <span>Listed</span>
                    <span className="ml-auto">
                      {formatEuro(item.listedPrice ?? item.price)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Percent className="size-3.5" />
                    <span>Fee</span>
                    <span className="ml-auto">
                      {formatEuro(item.serviceFee ?? "0")}
                    </span>
                  </div>
                  <OpenListingButton
                    url={item.listingUrl}
                    size="xs"
                    className="mt-3 w-full"
                  />
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
