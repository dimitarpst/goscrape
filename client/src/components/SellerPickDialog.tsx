import { useState } from "react"
import { Check } from "lucide-react"
import { Avatar } from "@/components/Avatar"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Ticks a few sellers and scrapes just those. Everyone starts ticked. */
export function SellerPickDialog({
  open,
  onOpenChange,
  sellers,
  onScrape,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  sellers: { sellerId: string; name: string }[]
  onScrape: (sellerIds: string[]) => void
}) {
  // Null means "not touched yet": every seller counts as ticked.
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const chosen = picked ?? new Set(sellers.map((seller) => seller.sellerId))

  const toggle = (sellerId: string) => {
    const next = new Set(chosen)
    if (next.has(sellerId)) next.delete(sellerId)
    else next.add(sellerId)
    setPicked(next)
  }

  const allOn = chosen.size === sellers.length
  const close = (next: boolean) => {
    if (!next) setPicked(null)
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <div className="flex items-center justify-between gap-3">
          <DialogTitle>Scrape which sellers?</DialogTitle>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => setPicked(allOn ? new Set() : new Set(sellers.map((seller) => seller.sellerId)))}
          >
            {allOn ? "None" : "All"}
          </Button>
        </div>
        <div className="-mx-2 min-h-0 overflow-y-auto">
          {sellers.map((seller) => {
            const on = chosen.has(seller.sellerId)
            return (
              <button
                key={seller.sellerId}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={seller.name}
                onClick={() => toggle(seller.sellerId)}
                className="flex w-full items-center gap-3 rounded-md py-2 pr-2 pl-3 text-left transition-colors hover:bg-foreground/8"
              >
                <Avatar name={seller.name} className="size-8 text-xs" />
                <span className="min-w-0 flex-1 truncate text-base leading-6">{seller.name}</span>
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-md border transition-colors",
                    on ? "border-primary bg-primary text-primary-foreground" : "border-foreground/25",
                  )}
                >
                  {on && <Check className="size-4" strokeWidth={2.5} />}
                </span>
              </button>
            )
          })}
        </div>
        <Button
          size="lg"
          className="w-full"
          disabled={chosen.size === 0}
          onClick={() => {
            onScrape(sellers.filter((seller) => chosen.has(seller.sellerId)).map((seller) => seller.sellerId))
            close(false)
          }}
        >
          {chosen.size === sellers.length
            ? "Scrape all sellers"
            : `Scrape ${chosen.size} ${chosen.size === 1 ? "seller" : "sellers"}`}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
