import type { ComparisonRow, DiamondItem } from "@/types"

function pctChange(before: number, after: number) {
  if (!before) return "N/A"
  return (((after - before) / before) * 100).toFixed(2)
}

export function parseChangePercent(change: string) {
  if (change === "N/A") return null
  const parsed = Number.parseFloat(change)
  return Number.isNaN(parsed) ? null : parsed
}

export type BuyerMetric = "price" | "ppd" | "diamonds"

export function getBuyerChangeClass(metric: BuyerMetric, change: string) {
  const num = parseChangePercent(change)
  if (num === null) return "text-muted-foreground"
  if (num === 0) return "text-muted-foreground"

  const improved =
    metric === "diamonds" ? num > 0 : num < 0

  return improved ? "text-emerald-400" : "text-destructive"
}

export function getBuyerChangeLabel(metric: BuyerMetric, change: string) {
  const num = parseChangePercent(change)
  if (num === null) return "No data"
  if (num === 0) return "Unchanged"

  const improved =
    metric === "diamonds" ? num > 0 : num < 0

  if (metric === "ppd") {
    return improved ? `${Math.abs(num).toFixed(1)}% cheaper per diamond` : `${num.toFixed(1)}% pricier per diamond`
  }
  if (metric === "price") {
    return improved ? `${Math.abs(num).toFixed(1)}% cheaper total` : `${num.toFixed(1)}% pricier total`
  }
  return improved
    ? `${num.toFixed(1)}% more diamonds`
    : `${Math.abs(num).toFixed(1)}% fewer diamonds`
}

export interface ComparisonSummary {
  total: number
  ppdImproved: number
  ppdWorse: number
  ppdSame: number
  avgPpdChange: number | null
}

/** Stable key across snapshots — titles change formatting but diamond count does not. */
export function getComparisonKey(item: DiamondItem): string {
  const diamonds = Number.parseInt(item.diamonds, 10)
  if (!Number.isNaN(diamonds)) return String(diamonds)
  return item.itemName
}

export function buildComparisonSummary(rows: ComparisonRow[]): ComparisonSummary {
  let ppdImproved = 0
  let ppdWorse = 0
  let ppdSame = 0
  let ppdSum = 0
  let ppdCount = 0

  for (const row of rows) {
    const change = parseChangePercent(row.ppdChange)
    if (change === null) continue
    if (change < 0) ppdImproved += 1
    else if (change > 0) ppdWorse += 1
    else ppdSame += 1
    ppdSum += change
    ppdCount += 1
  }

  return {
    total: rows.length,
    ppdImproved,
    ppdWorse,
    ppdSame,
    avgPpdChange: ppdCount > 0 ? ppdSum / ppdCount : null,
  }
}

function getChangeClass(change: string) {
  return getBuyerChangeClass("ppd", change)
}

export function buildComparison(
  snapshot1: DiamondItem[],
  snapshot2: DiamondItem[],
): ComparisonRow[] {
  const snapshot1Map = Object.fromEntries(
    snapshot1.map((item) => [getComparisonKey(item), item]),
  )

  return snapshot2
    .map((item2) => {
      const item1 = snapshot1Map[getComparisonKey(item2)]
      if (!item1) return null

      const price1 = item1.price !== "N/A" ? parseFloat(item1.price) : NaN
      const price2 = item2.price !== "N/A" ? parseFloat(item2.price) : NaN
      const diam1 = item1.diamonds !== "N/A" ? parseFloat(item1.diamonds) : NaN
      const diam2 = item2.diamonds !== "N/A" ? parseFloat(item2.diamonds) : NaN
      const ppd1 =
        item1.pricePerDiamond !== "N/A"
          ? parseFloat(item1.pricePerDiamond)
          : NaN
      const ppd2 =
        item2.pricePerDiamond !== "N/A"
          ? parseFloat(item2.pricePerDiamond)
          : NaN

      return {
        itemName: item2.itemName,
        snapshot1Price: Number.isNaN(price1) ? "N/A" : price1.toFixed(2),
        snapshot2Price: Number.isNaN(price2) ? "N/A" : price2.toFixed(2),
        priceChange:
          Number.isNaN(price1) || Number.isNaN(price2)
            ? "N/A"
            : pctChange(price1, price2),
        snapshot1Diamonds: Number.isNaN(diam1) ? "N/A" : diam1.toFixed(0),
        snapshot2Diamonds: Number.isNaN(diam2) ? "N/A" : diam2.toFixed(0),
        diamondsChange:
          Number.isNaN(diam1) || Number.isNaN(diam2)
            ? "N/A"
            : pctChange(diam1, diam2),
        snapshot1PPD: Number.isNaN(ppd1) ? "N/A" : ppd1.toFixed(6),
        snapshot2PPD: Number.isNaN(ppd2) ? "N/A" : ppd2.toFixed(6),
        ppdChange:
          Number.isNaN(ppd1) || Number.isNaN(ppd2)
            ? "N/A"
            : pctChange(ppd1, ppd2),
      }
    })
    .filter((row): row is ComparisonRow => row !== null)
    .sort((a, b) => {
      const aChange = parseChangePercent(a.ppdChange) ?? 0
      const bChange = parseChangePercent(b.ppdChange) ?? 0
      return aChange - bChange
    })
}

export { getChangeClass }
