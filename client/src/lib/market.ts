import { snapshotSortTime } from "@/lib/datetime"
import { parsePpd } from "@/lib/format"
import type { CrossSellerResponse } from "@/types"

export interface SellerStanding {
  sellerId: string
  name: string
  /** Lowest price per unit this seller offers, or null with no listings. */
  bestPerUnit: string | null
  /** Packs where this seller is the cheapest. */
  wins: number
  itemCount: number
  createdAt: string
  snapshotLabel: string
}

/** One line per seller from a market response: best price, how many packs they win, when scraped. */
export function sellerStandings(data: CrossSellerResponse): SellerStanding[] {
  const best = new Map<string, number>()
  for (const row of data.rows) {
    for (const [sellerId, listing] of Object.entries(row.bySeller)) {
      if (!listing) continue
      const ppu = parsePpd(listing.pricePerUnit)
      const current = best.get(sellerId)
      if (current === undefined || ppu < current) best.set(sellerId, ppu)
    }
  }
  return data.sellers
    .map((seller) => ({
      sellerId: seller.sellerId,
      name: seller.sellerName,
      bestPerUnit: best.has(seller.sellerId) ? String(best.get(seller.sellerId)) : null,
      wins: data.summary.winCounts[seller.sellerId] ?? 0,
      itemCount: seller.itemCount,
      createdAt: seller.createdAt,
      snapshotLabel: seller.snapshotLabel,
    }))
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        parsePpd(a.bestPerUnit ?? "") - parsePpd(b.bestPerUnit ?? "") ||
        snapshotSortTime(b.createdAt, b.snapshotLabel) - snapshotSortTime(a.createdAt, a.snapshotLabel),
    )
}
