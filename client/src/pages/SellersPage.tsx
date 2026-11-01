import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { Hero } from "@/components/Hero"
import { InlineAdd } from "@/components/InlineAdd"
import { Screen } from "@/components/Screen"
import { ScreenTopBar } from "@/components/ScreenTopBar"
import { useSellers } from "@/hooks/useSellers"
import { fetchLatestSnapshots } from "@/lib/api"
import { formatRelative } from "@/lib/datetime"
import { parseSellerId } from "@/lib/sellers"
import { DEFAULT_GAME_ID, type LatestSnapshotMeta } from "@/types"

export function SellersPage() {
  const navigate = useNavigate()
  const { sellers, loading, error, addSeller } = useSellers()
  const [latest, setLatest] = useState<LatestSnapshotMeta[]>([])

  useEffect(() => {
    fetchLatestSnapshots(DEFAULT_GAME_ID)
      .then(setLatest)
      .catch(() => setLatest([]))
  }, [sellers.length])

  const count = sellers.length

  return (
    <Screen
      aside={
        <>
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back="/" title="Sellers" />
          </div>
          <Hero
            className="mt-10 lg:my-auto"
            gameId={DEFAULT_GAME_ID}
            title={loading ? "Loading…" : `${count} ${count === 1 ? "seller" : "sellers"}`}
            line={
              count === 0 && !loading
                ? "Paste a Kaleoz store link to follow a seller."
                : "Kaleoz stores you keep an eye on."
            }
          />
        </>
      }
    >
      <div className="mt-8 lg:mt-0">
        <Group title="Your sellers">
          <div className="flex flex-wrap gap-2 px-2 pt-1 pb-1">
            {sellers.map((seller) => {
              const meta = latest.find((entry) => entry.sellerId === seller.sellerId)
              return (
                <Link
                  key={seller.sellerId}
                  to={`/seller/${seller.sellerId}`}
                  title={
                    meta
                      ? `${meta.itemCount} listings · ${formatRelative(meta.createdAt, meta.snapshotLabel)}`
                      : "Not scraped yet"
                  }
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-line pr-4 pl-1.5 text-sm font-medium transition-colors hover:bg-surface-high/60"
                >
                  <Avatar name={seller.name} className="size-7 text-xs" />
                  {seller.name}
                </Link>
              )
            })}
            <InlineAdd
              label="Add seller"
              placeholder="Kaleoz store link or seller ID"
              validate={(value) => parseSellerId(value) !== null}
              onSubmit={async (value) => {
                const seller = await addSeller(value)
                navigate(`/seller/${seller.sellerId}`)
              }}
            />
          </div>
        </Group>
      </div>
      {error && <p className="mt-4 px-4 text-sm text-error">{error}</p>}
    </Screen>
  )
}
