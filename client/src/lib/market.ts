import { snapshotSortTime } from "@/lib/datetime"
import { parsePpd } from "@/lib/format"
import type { CrossSellerResponse } from "@/types"

export interface SellerStanding {
  sellerId: string
  name: string
  /** This seller's best value: lowest price per unit, with the pack it buys. */
  best: { pricePerUnit: string; quantity: string; price: string } | null
  /** Packs where this seller is the cheapest. */
  wins: number
  itemCount: number
  createdAt: string
  snapshotLabel: string
}

/** One line per seller from a market response: best value, how many packs they win, when scraped. */
export function sellerStandings(data: CrossSellerResponse): SellerStanding[] {
  const best = new Map<string, SellerStanding["best"]>()
  for (const row of data.rows) {
    for (const [sellerId, listing] of Object.entries(row.bySeller)) {
      if (!listing) continue
      const current = best.get(sellerId)
      if (!current || parsePpd(listing.pricePerUnit) < parsePpd(current.pricePerUnit)) {
        best.set(sellerId, {
          pricePerUnit: listing.pricePerUnit,
          quantity: row.quantity,
          price: listing.price,
        })
      }
    }
  }
  return data.sellers
    .map((seller) => ({
      sellerId: seller.sellerId,
      name: seller.sellerName,
      best: best.get(seller.sellerId) ?? null,
      wins: data.summary.winCounts[seller.sellerId] ?? 0,
      itemCount: seller.itemCount,
      createdAt: seller.createdAt,
      snapshotLabel: seller.snapshotLabel,
    }))
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        parsePpd(a.best?.pricePerUnit ?? "") - parsePpd(b.best?.pricePerUnit ?? "") ||
        snapshotSortTime(b.createdAt, b.snapshotLabel) - snapshotSortTime(a.createdAt, a.snapshotLabel),
    )
}
