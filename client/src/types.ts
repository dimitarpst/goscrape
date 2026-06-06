export interface Seller {
  id: string
  sellerId: string
  name: string
  addedAt: string
}

export interface SellerMeta {
  sellerId: string
  sellerName: string
  totalPages: number
}

export interface DiamondItem {
  itemName: string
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
