import type { DiamondItem } from "@/types"

export async function scrapeSellerPage(
  sellerId: string,
  gameId: string,
  page: number,
  signal?: AbortSignal,
) {
  const response = await fetch(
    `/scrapePage?sellerId=${sellerId}&gameId=${gameId}&page=${page}`,
    { signal },
  )

  if (!response.ok) {
    throw new Error(`Failed to scrape page ${page}`)
  }

  const payload = (await response.json()) as {
    page: number
    totalPages: number
    items: Omit<DiamondItem, "page">[]
  }

  return {
    page: payload.page,
    totalPages: payload.totalPages,
    items: payload.items.map((item) => ({
      ...item,
      page: payload.page,
    })),
  }
}
