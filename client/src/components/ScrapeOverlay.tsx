import { useEffect, useState } from "react"
import { Pause, Play, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { ScrapeStatus } from "@/types"

const IDLE_MESSAGES = [
  "Connecting to Kaleoz storefront…",
  "Pulling live listings…",
  "Applying game filter…",
  "Reading listed prices…",
  "Adding service fees…",
  "Computing true checkout cost…",
  "Ranking €/diamond…",
]

interface ScrapeOverlayProps {
  open: boolean
  status: ScrapeStatus
  sellerName: string
  currentPage: number
  totalPages: number
  itemCount: number
  progress: number
  onPause: () => void
  onResume: () => void
  onStop: () => void
  batchLabel?: string
}

export function ScrapeOverlay({
  open,
  status,
  sellerName,
  currentPage,
  totalPages,
  itemCount,
  progress,
  onPause,
  onResume,
  onStop,
  batchLabel,
}: ScrapeOverlayProps) {
  const [messageIndex, setMessageIndex] = useState(0)
  const isPaused = status === "paused"

  useEffect(() => {
    if (!open || isPaused) return

    const timer = window.setInterval(() => {
      setMessageIndex((value) => (value + 1) % IDLE_MESSAGES.length)
    }, 2400)

    return () => window.clearInterval(timer)
  }, [open, isPaused])

  if (!open) return null

  const pageNote = batchLabel
    ? `${batchLabel} · Page ${Math.min(currentPage, totalPages)} of ${totalPages} — ${itemCount} items captured`
    : currentPage > 1
      ? `Page ${Math.min(currentPage, totalPages)} of ${totalPages} — ${itemCount} items captured`
      : `Scanning page 1 of ${totalPages}`

  return (
    <div className="scrape-overlay animate-overlay-in fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="scrape-overlay__noise pointer-events-none absolute inset-0" />
      <div className="scrape-overlay__glow pointer-events-none absolute inset-0" />

      <div className="relative w-full max-w-xl text-center">
        <div className="mx-auto mb-10 flex size-36 items-center justify-center">
          <div className="scrape-gem-ring absolute size-36 rounded-full" />
          <div className="scrape-gem-core relative flex size-24 items-center justify-center rounded-3xl">
            <span className="font-display text-4xl font-bold text-primary-foreground">
              {Math.min(progress, 100)}
            </span>
            <span className="absolute -bottom-6 font-mono text-xs tracking-[0.2em] text-muted-foreground uppercase">
              percent
            </span>
          </div>
        </div>

        <p className="font-mono text-xs tracking-[0.35em] text-primary uppercase">
          {isPaused ? "Paused" : "Live scrape"}
        </p>
        <h2 className="font-display mt-3 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
          {sellerName}
        </h2>
        <p className="mx-auto mt-4 max-w-md text-lg text-muted-foreground">
          {isPaused
            ? "Scrape on hold. Resume when you're ready."
            : IDLE_MESSAGES[messageIndex]}
        </p>
        <p className="mt-3 font-mono text-sm text-foreground/80">{pageNote}</p>

        <div className="mx-auto mt-8 flex h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-muted/60">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
            style={{ width: `${Math.min(progress, 100)}%` }}
          />
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          {isPaused ? (
            <Button size="lg" onClick={onResume} className="gap-2 px-8">
              <Play className="size-4" />
              Resume
            </Button>
          ) : (
            <Button
              size="lg"
              variant="secondary"
              onClick={onPause}
              className="gap-2 px-8"
            >
              <Pause className="size-4" />
              Pause
            </Button>
          )}
          <Button
            size="lg"
            variant="destructive"
            onClick={onStop}
            className="gap-2 px-8"
          >
            <Square className="size-4" />
            Stop
          </Button>
        </div>
      </div>
    </div>
  )
}
