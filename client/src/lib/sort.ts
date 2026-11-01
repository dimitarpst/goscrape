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

export type SortDir = "asc" | "desc"

export interface SortState {
  key: string
  dir: SortDir
}

/** The order after a header is clicked: a new column starts its natural way, the same column flips. */
export function nextSort(current: SortState | null, key: string, natural: SortDir = "asc"): SortState {
  if (current?.key !== key) return { key, dir: natural }
  return { key, dir: current.dir === "asc" ? "desc" : "asc" }
}

/** Orders two numbers; rows without one go last whichever way the column runs. */
export function compareNumbers(
  dir: SortDir,
  a: number | null | undefined,
  b: number | null | undefined,
) {
  const left = a !== null && a !== undefined && Number.isFinite(a) ? a : null
  const right = b !== null && b !== undefined && Number.isFinite(b) ? b : null
  if (left === null && right === null) return 0
  if (left === null) return 1
  if (right === null) return -1
  return dir === "asc" ? left - right : right - left
}

export function compareStrings(dir: SortDir, a: string | null | undefined, b: string | null | undefined) {
  const left = a ?? ""
  const right = b ?? ""
  if (!left && !right) return 0
  if (!left) return 1
  if (!right) return -1
  const order = left.localeCompare(right, undefined, { sensitivity: "base" })
  return dir === "asc" ? order : -order
}
