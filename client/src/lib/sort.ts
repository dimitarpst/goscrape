import { getGameCurrencyLabels } from "@/lib/gameConfig"
import { parsePpd } from "@/lib/format"
import type { CrossSellerRow, DiamondItem } from "@/types"

export type SortKey =
  | "ppd-asc"
  | "ppd-desc"
  | "diamonds-desc"
  | "diamonds-asc"
  | "price-asc"
  | "price-desc"
  | "name-asc"
  | "page-asc"

export function getSortOptions(gameId: string) {
  const labels = getGameCurrencyLabels(gameId)

  return [
    { key: "ppd-asc" as const, label: labels.sortBestLabel },
    { key: "ppd-desc" as const, label: labels.sortWorstLabel },
    { key: "diamonds-desc" as const, label: labels.sortMostLabel },
    { key: "diamonds-asc" as const, label: labels.sortFewestLabel },
    { key: "price-asc" as const, label: "Cheapest total" },
    { key: "price-desc" as const, label: "Most expensive" },
    { key: "name-asc" as const, label: "Name A–Z" },
    { key: "page-asc" as const, label: "Page order" },
  ]
}

function parseDiamonds(value: string) {
  const parsed = Number.parseInt(value, 10)
  return Number.isNaN(parsed) ? 0 : parsed
}

function parsePrice(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function sortDiamondItems(items: DiamondItem[], sortKey: SortKey) {
  const sorted = [...items]

  sorted.sort((a, b) => {
    switch (sortKey) {
      case "ppd-asc":
        return parsePpd(a.pricePerDiamond) - parsePpd(b.pricePerDiamond)
      case "ppd-desc":
        return parsePpd(b.pricePerDiamond) - parsePpd(a.pricePerDiamond)
      case "diamonds-desc":
        return parseDiamonds(b.diamonds) - parseDiamonds(a.diamonds)
      case "diamonds-asc":
        return parseDiamonds(a.diamonds) - parseDiamonds(b.diamonds)
      case "price-asc":
        return parsePrice(a.price) - parsePrice(b.price)
      case "price-desc":
        return parsePrice(b.price) - parsePrice(a.price)
      case "name-asc":
        return a.itemName.localeCompare(b.itemName)
      case "page-asc":
        return a.page - b.page || a.itemName.localeCompare(b.itemName)
      default:
        return 0
    }
  })

  return sorted
}

function getBestListing(row: CrossSellerRow) {
  if (row.bestSellerId && row.bySeller[row.bestSellerId]) {
    return row.bySeller[row.bestSellerId]
  }
  return Object.values(row.bySeller).find(Boolean) ?? null
}

export function sortCrossSellerRows(rows: CrossSellerRow[], sortKey: SortKey) {
  const sorted = [...rows]

  sorted.sort((a, b) => {
    const aBest = getBestListing(a)
    const bBest = getBestListing(b)

    switch (sortKey) {
      case "ppd-asc":
        return (
          parsePpd(aBest?.pricePerUnit ?? "999") -
          parsePpd(bBest?.pricePerUnit ?? "999")
        )
      case "ppd-desc":
        return (
          parsePpd(bBest?.pricePerUnit ?? "0") -
          parsePpd(aBest?.pricePerUnit ?? "0")
        )
      case "diamonds-desc":
        return parseDiamonds(b.quantity) - parseDiamonds(a.quantity)
      case "diamonds-asc":
        return parseDiamonds(a.quantity) - parseDiamonds(b.quantity)
      case "price-asc":
        return parsePrice(aBest?.price ?? "999") - parsePrice(bBest?.price ?? "999")
      case "price-desc":
        return parsePrice(bBest?.price ?? "0") - parsePrice(aBest?.price ?? "0")
      case "name-asc":
        return (aBest?.itemName ?? "").localeCompare(bBest?.itemName ?? "")
      case "page-asc": {
        const aPage = aBest?.page ?? 0
        const bPage = bBest?.page ?? 0
        return aPage - bPage || (aBest?.itemName ?? "").localeCompare(bBest?.itemName ?? "")
      }
      default:
        return 0
    }
  })

  return sorted
}
