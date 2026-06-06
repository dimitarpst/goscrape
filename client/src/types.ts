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
  listedPrice: string
  serviceFee: string
  price: string
  diamonds: string
  pricePerDiamond: string
  page: number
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
}

export type ScrapeStatus = "idle" | "running" | "paused" | "complete" | "stopped"
