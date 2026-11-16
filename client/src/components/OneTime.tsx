import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import type { UsedOffer } from "@/types"

/** An offer that works once per game account ("Limit 1 time / ID", "ONLY ONCE", "1x"). */
export interface OneTimeOffer {
  /** The game's first top-up tier it uses up, e.g. 500 for "500 + 500". */
  tier: number
  itemName: string
  sellerName?: string | null
}

/**
 * The "1×" tag on a one-time offer. It sits above the row's own link, so a
 * tap opens the "already used it?" question instead of the listing.
 */
export function OneTimeBadge({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClick()
      }}
      title="Works once per account. Tap if you've used it."
      aria-label="Once per account: mark as used"
      className={cn(
        "relative z-10 inline-flex h-6 shrink-0 items-center rounded-full border border-line px-2 text-xs leading-4 font-medium text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
        className,
      )}
    >
      1×
    </button>
  )
}

/** "Already used it?" for one one-time offer. Yes hides its whole tier for this person, everywhere. */
export function MarkUsedDialog({
  offer,
  onOpenChange,
  onConfirm,
}: {
  offer: OneTimeOffer | null
  onOpenChange: (open: boolean) => void
  onConfirm: (offer: OneTimeOffer) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  // Kept while the dialog animates out, so its text doesn't blank.
  const [shown, setShown] = useState<OneTimeOffer | null>(offer)
  if (offer && offer !== shown) setShown(offer)

  const confirm = async () => {
    if (!offer) return
    setBusy(true)
    try {
      await onConfirm(offer)
      toast(`Hidden: one-time ${offer.tier} offers`, { description: "Show them again from Used offers." })
      onOpenChange(false)
    } catch (error) {
      toast.error("Couldn't save that", {
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={offer !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Once per account</DialogTitle>
        {shown && (
          <div className="flex flex-col gap-3 text-base leading-6 text-muted-foreground">
            <p>
              <span className="text-foreground">
                {shown.sellerName ? `${shown.sellerName}: ` : ""}
                {shown.itemName}
              </span>{" "}
              uses the game's first top-up bonus for the {shown.tier} tier, which each account gets
              once.
            </p>
            <p>
              Already used it? Every seller's one-time {shown.tier} offers will be hidden for you:
              here, in Ask and in the AI connector. Regular packs stay.
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="text" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void confirm()} disabled={busy}>
            {busy ? "Saving…" : "I've used it"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The tiers this person has marked used, each with a way back. */
export function UsedOffersDialog({
  open,
  onOpenChange,
  offers,
  onShowAgain,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  offers: UsedOffer[]
  onShowAgain: (tier: number) => Promise<void>
}) {
  const [busyTier, setBusyTier] = useState<number | null>(null)

  const showAgain = async (tier: number) => {
    setBusyTier(tier)
    try {
      await onShowAgain(tier)
    } catch (error) {
      toast.error("Couldn't save that", {
        description: error instanceof Error ? error.message : undefined,
      })
    } finally {
      setBusyTier(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Used offers</DialogTitle>
        <DialogDescription className="text-base leading-6">
          One-time offers on these first top-up tiers are hidden for you. Show a tier again when the
          game resets its bonus.
        </DialogDescription>
        <div className="-mx-2 min-h-0 overflow-y-auto">
          {offers.length === 0 ? (
            <p className="px-2 py-3 text-base text-muted-foreground">
              None yet. Tap the 1× tag on an offer you've already used.
            </p>
          ) : (
            offers.map((offer) => (
              <div key={offer.tier} className="flex items-center gap-2 rounded-md py-2 pr-1 pl-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base leading-6">{offer.tier} tier</span>
                  {(offer.sellerName || offer.itemName) && (
                    <span className="block truncate text-sm leading-5 text-muted-foreground">
                      {[offer.sellerName, offer.itemName].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <Button
                  variant="quiet"
                  size="sm"
                  disabled={busyTier !== null}
                  onClick={() => void showAgain(offer.tier)}
                >
                  {busyTier === offer.tier ? "…" : "Show again"}
                </Button>
              </div>
            ))
          )}
        </div>
        <div className="flex justify-end">
          <Button variant="text" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
