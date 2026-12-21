export interface Seller {
  id: string
  sellerId: string
  name: string
  addedAt: string
}

export interface GameOption {
  id: string
  name: string
}

export interface SellerMeta {
  sellerId: string
  sellerName: string
  totalPages: number
  gameId?: string
}

export const DEFAULT_GAME_ID = "130"
export const DEFAULT_GAME_NAME = "Mobile Legends: Bang Bang"
export const ML_DEFAULT_MAX_DIAMONDS = 2000
export const ML_EXPANDED_MAX_DIAMONDS = 5000

export interface DiamondItem {
  itemName: string
  imageUrl?: string | null
  listingUrl?: string | null
  listedPrice: string | null
  serviceFee: string
  price: string
  diamonds: string
  pricePerDiamond: string
  page?: number
  /** Set on an offer that works once per game account: the first top-up tier it uses up. */
  oneTimeTier?: number
  /** Scrapes since Kaleoz's December 2026 redesign: the pack's region ("Global", "Global 2", "Indonesia", …). */
  region?: string | null
  /** Scrapes since December 2026: a seller's Top Up page for one region, or one of their Game Offers listings. */
  source?: "topup" | "offer"
  itemId?: string
  listingTitle?: string
  stock?: number | null
}

export interface ComparisonRow {
  itemName: string
  snapshot1Price: string
  snapshot2Price: string
  priceChange: string
  snapshot1Diamonds: string
  snapshot2Diamonds: string
  diamondsChange: string
  snapshot1PPD: string
  snapshot2PPD: string
  ppdChange: string
  /** The newer scrape's listing, so a row can open it. */
  listingUrl?: string | null
  imageUrl?: string | null
}

export interface CrossSellerListing {
  price: string
  pricePerUnit: string
  listedPrice: string | null
  serviceFee: string
  quantity: string
  itemName: string
  imageUrl: string | null
  listingUrl: string | null
  snapshotId: number
  snapshotLabel: string
  page?: number
  /** Works once per game account: the first top-up tier it uses up. */
  oneTimeTier?: number | null
}

export interface CrossSellerRow {
  matchKey: string
  quantity: string
  imageUrl: string | null
  itemNames: Record<string, string>
  bySeller: Record<string, CrossSellerListing | null>
  bestSellerId: string | null
  worstSellerId: string | null
  sellerCount: number
  spreadPct: string
  savingsPerUnit: string
}

export interface CrossSellerSellerMeta {
  sellerId: string
  sellerName: string
  snapshotId: number
  snapshotLabel: string
  createdAt: string
  itemCount: number
}

export interface CrossSellerBestDeal {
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

export interface CrossSellerSummary {
  totalListings: number
  totalOffers: number
  matchedAcrossSellers: number
  sellerOnlyKeys: Record<string, number>
  winCounts: Record<string, number>
  avgSpreadPct: number | null
  bestOverall: CrossSellerBestDeal | null
}

export interface CrossSellerResponse {
  gameId: string
  gameName: string | null
  sellers: CrossSellerSellerMeta[]
  rows: CrossSellerRow[]
  summary: CrossSellerSummary
  /** The first top-up tiers this person has used: their one-time offers are left out of rows. */
  usedOffers?: UsedOffer[]
}

/** A first top-up tier someone has used up. One-time offers on it are hidden from them. */
export interface UsedOffer {
  gameId: string
  tier: number
  itemName: string | null
  sellerName: string | null
  markedAt: string
}

export interface LatestSnapshotMeta extends CrossSellerSellerMeta {
  gameId: string
  gameName: string | null
}
