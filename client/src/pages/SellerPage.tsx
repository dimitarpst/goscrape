import { useState } from "react"
import { ArrowLeft, ExternalLink, Receipt, Trash2 } from "lucide-react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { toast } from "sonner"
import { ComparisonDialog } from "@/components/ComparisonDialog"
import { DiamondsTable } from "@/components/DiamondsTable"
import { ScraperControls } from "@/components/ScraperControls"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { useScraper } from "@/hooks/useScraper"
import { useSellers } from "@/hooks/useSellers"
import { saveSnapshot } from "@/lib/api"
import { sellerStoreUrl } from "@/lib/sellers"

export function SellerPage() {
  const { sellerId = "" } = useParams()
  const navigate = useNavigate()
  const { sellers, loading, removeSeller } = useSellers()
  const [snapshotVersion, setSnapshotVersion] = useState(0)

  const seller = sellers.find((entry) => entry.sellerId === sellerId)

  const {
    data,
    status,
    currentPage,
    totalPages,
    start,
    pause,
    resume,
    stop,
    isComplete,
    isRunning,
    isPaused,
  } = useScraper(sellerId, Boolean(seller))

  const progress =
    status === "complete"
      ? 100
      : Math.round(
          ((Math.min(currentPage, totalPages) - 1) / totalPages) * 100,
        )

  const handleSave = async () => {
    const saved = await saveSnapshot(sellerId, data)
    toast.success("Snapshot saved", { description: saved.label })
    setSnapshotVersion((value) => value + 1)
  }

  const handleRemove = async () => {
    await removeSeller(sellerId)
    toast.success("Seller removed")
    navigate("/")
  }

  const statusLabel = {
    idle: "Ready",
    running: "Scraping",
    paused: "Paused",
    complete: "Complete",
    stopped: "Stopped",
  }[status]

  if (loading) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-16 text-center text-muted-foreground">
          Loading seller...
        </CardContent>
      </Card>
    )
  }

  if (!seller) {
    return (
      <Card className="border-dashed">
        <CardContent className="space-y-4 py-16 text-center">
          <p className="text-muted-foreground">Seller not found.</p>
          <Button render={<Link to="/" />}>Back to hub</Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 gap-2 text-muted-foreground"
            render={<Link to="/" />}
          >
            <ArrowLeft className="size-4" />
            All sellers
          </Button>

          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {seller.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Seller {seller.sellerId}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isRunning ? "default" : "outline"}>{statusLabel}</Badge>
          <Badge variant="secondary">{totalPages} pages</Badge>
          <a
            href={sellerStoreUrl(seller.sellerId)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary"
          >
            Kaleoz
            <ExternalLink className="size-3.5" />
          </a>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => void handleRemove()}
            disabled={isRunning || isPaused}
          >
            <Trash2 className="size-4" />
            Remove
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <Card className="border-border/80 bg-card/80">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Scraper</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <ScraperControls
              status={status}
              currentPage={currentPage}
              totalPages={totalPages}
              onStart={() => void start()}
              onPause={pause}
              onResume={resume}
              onStop={stop}
              onSave={handleSave}
              canSave={isComplete && data.length > 0}
            />

            {(isRunning || isPaused) && (
              <div className="space-y-2">
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>Progress</span>
                  <span>{progress}%</span>
                </div>
                <Progress value={progress} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-primary/20 bg-card/80">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="size-4 text-primary" />
              Fee
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg bg-muted/60 px-3 py-2 font-mono text-foreground">
              listed + (listed × 4.4%) + €0.22
            </div>
            <Separator />
            <p className="text-muted-foreground">{data.length} items loaded</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">Results</h2>
        <ComparisonDialog
          key={snapshotVersion}
          sellerId={seller.sellerId}
          currentData={data}
          includeCurrent={isComplete}
        />
      </div>

      <DiamondsTable data={data} />
    </div>
  )
}
