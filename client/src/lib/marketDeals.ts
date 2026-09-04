import { parsePpd } from "@/lib/format"
import type { CrossSellerResponse } from "@/types"

export interface MarketDeal {
  sellerId: string
  sellerName: string
  quantity: string
  matchKey: string
  sellerCount: number
  exclusive: boolean
  price: string
  pricePerUnit: string
  itemName: string
  listingUrl: string | null
  imageUrl: string | null
  snapshotId: number
}

export function flattenCrossSellerDeals(data: CrossSellerResponse): MarketDeal[] {
  const sellerNames = Object.fromEntries(
    data.sellers.map((seller) => [seller.sellerId, seller.sellerName]),
  )
  const deals: MarketDeal[] = []

  for (const row of data.rows) {
    for (const [sellerId, listing] of Object.entries(row.bySeller)) {
      if (!listing) continue

      deals.push({
        sellerId,
        sellerName: sellerNames[sellerId] ?? sellerId,
        quantity: row.quantity,
        matchKey: row.matchKey,
        sellerCount: row.sellerCount,
        exclusive: row.sellerCount === 1,
        price: listing.price,
        pricePerUnit: listing.pricePerUnit,
        itemName: listing.itemName,
        listingUrl: listing.listingUrl,
        imageUrl: listing.imageUrl ?? row.imageUrl,
        snapshotId: listing.snapshotId,
      })
    }
  }

  return deals.sort(
    (a, b) => parsePpd(a.pricePerUnit) - parsePpd(b.pricePerUnit),
  )
}
