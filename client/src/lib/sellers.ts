import type { SellerMeta } from "@/types"

export function parseSellerId(input: string) {
  const trimmed = input.trim()

  const urlMatch = trimmed.match(/seller_id=(\d+)/i)
  if (urlMatch) return urlMatch[1]

  if (/^\d+$/.test(trimmed)) return trimmed

  return null
}

export async function fetchSellerMeta(sellerId: string): Promise<SellerMeta> {
  const response = await fetch(`/sellerMeta?sellerId=${sellerId}`)
  if (!response.ok) {
    throw new Error("Could not fetch seller info")
  }
  return response.json() as Promise<SellerMeta>
}

export function sellerStoreUrl(sellerId: string) {
  return `https://www.kaleoz.com/seller/stores?seller_id=${sellerId}`
}
