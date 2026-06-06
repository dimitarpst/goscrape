import type { ComparisonRow, DiamondItem } from "@/types"

function pctChange(before: number, after: number) {
  if (!before) return "N/A"
  return (((after - before) / before) * 100).toFixed(2)
}

function getChangeClass(change: string) {
  if (change === "N/A") return ""
  const num = parseFloat(change)
  if (num > 0) return "text-emerald-500"
  if (num < 0) return "text-destructive"
  return "text-muted-foreground"
}

export function buildComparison(
  snapshot1: DiamondItem[],
  snapshot2: DiamondItem[],
): ComparisonRow[] {
  const snapshot1Map = Object.fromEntries(
    snapshot1.map((item) => [item.itemName, item]),
  )

  return snapshot2
    .map((item2) => {
      const item1 = snapshot1Map[item2.itemName]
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
}

export { getChangeClass }
