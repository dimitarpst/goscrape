import { parsePpd, parseQuantity } from "@/lib/format"
import type { DiamondItem } from "@/types"

/** Smallest pack first; same pack, cheapest per unit first. */
export function sortItemsByQuantity(items: DiamondItem[]) {
  return [...items].sort(
    (a, b) =>
      parseQuantity(a.diamonds) - parseQuantity(b.diamonds) ||
      parsePpd(a.pricePerDiamond) - parsePpd(b.pricePerDiamond),
  )
}

/** The item with the lowest price per unit, or null. */
export function cheapestItem(items: DiamondItem[]) {
  let best: DiamondItem | null = null
  for (const item of items) {
    if (!best || parsePpd(item.pricePerDiamond) < parsePpd(best.pricePerDiamond)) {
      best = item
    }
  }
  return best
}
