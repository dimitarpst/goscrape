import type { GameOption, SellerMeta } from "@/types"
import { DEFAULT_GAME_ID } from "@/types"

export function parseSellerId(input: string) {
  const trimmed = input.trim()

  // Store links: kaleoz.com/seller/2382356 (since December 2026) or the old /seller/stores?seller_id=2382356.
  const urlMatch = trimmed.match(/seller_id=(\d+)/i) ?? trimmed.match(/\/seller\/(\d+)/i)
  if (urlMatch) return urlMatch[1]

  if (/^\d+$/.test(trimmed)) return trimmed

  return null
}

export async function fetchSellerGames(sellerId: string): Promise<GameOption[]> {
  const response = await fetch(`/sellerGames?sellerId=${sellerId}`)
  if (!response.ok) {
    throw new Error("Could not fetch seller games")
  }

  const payload = (await response.json()) as { games: GameOption[] }
  return payload.games
}

export async function fetchSellerMeta(
  sellerId: string,
  gameId = DEFAULT_GAME_ID,
): Promise<SellerMeta> {
  const response = await fetch(
    `/sellerMeta?sellerId=${sellerId}&gameId=${gameId}`,
  )
  if (!response.ok) {
    throw new Error("Could not fetch seller info")
  }
  return response.json() as Promise<SellerMeta>
}

export function sellerStoreUrl(sellerId: string) {
  return `https://www.kaleoz.com/seller/${sellerId}`
}
