import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Avatar } from "@/components/Avatar"
import { Group } from "@/components/Group"
import { InlineAdd } from "@/components/InlineAdd"
import { Row } from "@/components/Row"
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

  const add = (
    <InlineAdd
      label="Add seller"
      placeholder="Kaleoz store link or seller ID"
      validate={(value) => parseSellerId(value) !== null}
      onSubmit={async (value) => {
        const seller = await addSeller(value)
        navigate(`/seller/${seller.sellerId}`)
      }}
    />
  )

  return (
    <Screen
      aside={
        <>
          <div className="pt-2 lg:pt-0">
            <ScreenTopBar back="/" title="Sellers" />
          </div>
          <p className="mt-2 hidden text-sm text-muted-foreground lg:block">
            Paste a Kaleoz store link to follow another seller.
          </p>
          <div className="mt-5 hidden lg:block">
            <Group>{add}</Group>
          </div>
          {error && <p className="mt-4 hidden px-4 text-sm text-error lg:block">{error}</p>}
        </>
      }
    >
      <div className="mt-3 lg:mt-0">
        <Group>
          {loading ? (
            <Row label={<span className="text-muted-foreground">Loading…</span>} trailing="none" />
          ) : (
            sellers.map((seller) => {
              const meta = latest.find((entry) => entry.sellerId === seller.sellerId)
              return (
                <Row
                  key={seller.sellerId}
                  leading={<Avatar name={seller.name} />}
                  label={seller.name}
                  detail={
                    meta
                      ? `${meta.itemCount} listings · ${formatRelative(meta.createdAt, meta.snapshotLabel)}`
                      : "Not scraped yet"
                  }
                  to={`/seller/${seller.sellerId}`}
                />
              )
            })
          )}
          <div className="lg:hidden">{add}</div>
        </Group>
      </div>
      {error && <p className="mt-4 px-4 text-sm text-error lg:hidden">{error}</p>}
    </Screen>
  )
}
