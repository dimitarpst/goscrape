import { parsePpd } from "@/lib/format"
import type { DiamondItem } from "@/types"

export type SortKey =
  | "ppd-asc"
  | "ppd-desc"
  | "diamonds-desc"
  | "diamonds-asc"
  | "price-asc"
  | "price-desc"
  | "name-asc"
  | "page-asc"

export const SORT_OPTIONS: {
  key: SortKey
  label: string
}[] = [
  { key: "ppd-asc", label: "Best €/diamond" },
  { key: "ppd-desc", label: "Worst €/diamond" },
  { key: "diamonds-desc", label: "Most diamonds" },
  { key: "diamonds-asc", label: "Fewest diamonds" },
  { key: "price-asc", label: "Cheapest total" },
  { key: "price-desc", label: "Most expensive" },
  { key: "name-asc", label: "Name A–Z" },
  { key: "page-asc", label: "Page order" },
]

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
