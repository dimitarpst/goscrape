import { toast } from "sonner"
import { BrandName } from "@/components/BrandName"
import { AddSellerForm } from "@/components/AddSellerForm"
import { SellerDoor } from "@/components/SellerDoor"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useSellers } from "@/hooks/useSellers"
import { Scale } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import { useAccess } from "@/context/AccessContext"

export function HomePage() {
  const { canManage } = useAccess()
  const navigate = useNavigate()
  const { sellers, loading, error, addSeller, refreshSellers } = useSellers()

  const handleAddSeller = async (input: string) => {
    try {
      const seller = await addSeller(input)
      toast.success("Seller added", {
        description: `${seller.name} is ready to scrape`,
      })
      navigate(`/seller/${seller.sellerId}`)
    } catch (error) {
      toast.error((error as Error).message)
      throw error
    }
  }

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
          Track every deal
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          <BrandName /> pulls live Kaleoz listings, shows true €/unit pricing,
          and compares snapshots in seconds.
        </p>
      </div>

      {sellers.length >= 2 && (
        <Card className="rounded-3xl border-primary/25 bg-primary/5 backdrop-blur">
          <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 font-mono text-xs tracking-[0.3em] text-primary uppercase">
                <Scale className="size-3.5" />
                Cross-seller market
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight">
                Who has the best deal?
              </h2>
              <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                Match pack sizes across all your sellers and see who wins on
                true €/unit pricing.
              </p>
            </div>
            <Button size="lg" render={<Link to="/market" />}>
              Open market compare
            </Button>
          </CardContent>
        </Card>
      )}

      {canManage && <Card className="rounded-3xl border-border/80 bg-card/60 backdrop-blur">
        <CardHeader>
          <CardTitle className="font-display text-xl">Add seller</CardTitle>
        </CardHeader>
        <CardContent>
          <AddSellerForm onAdd={handleAddSeller} />
        </CardContent>
      </Card>}

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold tracking-tight">
            Your sellers
          </h2>
          <Badge variant="secondary">{sellers.length} doors</Badge>
        </div>

        {loading ? (
          <Card className="border-dashed">
            <CardContent className="py-16 text-center text-muted-foreground">
              Loading sellers...
            </CardContent>
          </Card>
        ) : error ? (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="space-y-3 py-10 text-center">
              <p className="font-medium text-foreground">
                Could not reach the API
              </p>
              <p className="text-sm text-muted-foreground">{error}</p>
              <Button onClick={() => void refreshSellers()}>Retry</Button>
            </CardContent>
          </Card>
        ) : sellers.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-16 text-center text-muted-foreground">
              No sellers yet. Add one above to open your first door.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sellers.map((seller, index) => (
              <SellerDoor key={seller.sellerId} seller={seller} index={index} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
