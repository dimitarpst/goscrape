import { useCallback, useEffect, useState } from "react"
import { createSeller, deleteSeller, fetchSellers } from "@/lib/api"
import { fetchSellerMeta, parseSellerId } from "@/lib/sellers"
import type { Seller } from "@/types"

export function useSellers() {
  const [sellers, setSellers] = useState<Seller[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const refreshSellers = useCallback(async () => {
    const next = await fetchSellers()
    setSellers(next)
    setError(null)
    return next
  }, [])

  useEffect(() => {
    refreshSellers()
      .catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load sellers from the API",
        )
      })
      .finally(() => setLoading(false))
  }, [refreshSellers])

  const addSeller = useCallback(
    async (input: string) => {
      const sellerId = parseSellerId(input)
      if (!sellerId) {
        throw new Error("Enter a valid Kaleoz seller ID or store URL")
      }

      if (sellers.some((seller) => seller.sellerId === sellerId)) {
        throw new Error("This seller is already in your hub")
      }

      const meta = await fetchSellerMeta(sellerId)
      const seller = await createSeller(sellerId, meta.sellerName)
      setSellers((prev) => [...prev, seller])
      return seller
    },
    [sellers],
  )

  const removeSeller = useCallback(async (sellerId: string) => {
    await deleteSeller(sellerId)
    setSellers((prev) => prev.filter((seller) => seller.sellerId !== sellerId))
  }, [])

  return {
    sellers,
    loading,
    error,
    addSeller,
    removeSeller,
    refreshSellers,
  }
}
