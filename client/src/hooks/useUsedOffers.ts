import { useCallback, useEffect, useMemo, useState } from "react"
import { fetchUsedOffers, markOfferUsed, unmarkOfferUsed } from "@/lib/api"
import type { UsedOffer } from "@/types"

/**
 * The first top-up tiers this person has used, for one game. Their one-time
 * offers stay hidden; marking or showing one again bumps `version`, so lists
 * built on the server (the market) can load again.
 */
export function useUsedOffers(gameId: string) {
  const [state, setState] = useState<{ gameId: string; offers: UsedOffer[] } | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let ignore = false
    fetchUsedOffers(gameId)
      .then((offers) => !ignore && setState({ gameId, offers }))
      // Without the list nothing is hidden, which is the safe way to be wrong.
      .catch(() => !ignore && setState({ gameId, offers: [] }))
    return () => {
      ignore = true
    }
  }, [gameId, version])

  const offers = useMemo(() => (state?.gameId === gameId ? state.offers : []), [gameId, state])
  const usedTiers = useMemo(() => new Set(offers.map((offer) => offer.tier)), [offers])

  const markUsed = useCallback(
    async (offer: { tier: number; itemName?: string | null; sellerName?: string | null }) => {
      await markOfferUsed({ gameId, ...offer })
      setVersion((v) => v + 1)
    },
    [gameId],
  )

  const showAgain = useCallback(
    async (tier: number) => {
      await unmarkOfferUsed(gameId, tier)
      setVersion((v) => v + 1)
    },
    [gameId],
  )

  return { offers, usedTiers, version, markUsed, showAgain }
}
