import { Check, Minus, X } from "lucide-react"
import { Avatar } from "@/components/Avatar"
import { Spinner } from "@/components/Spinner"
import { Button } from "@/components/ui/button"
import type { ScrapeJob, SellerScrapeProgress } from "@/lib/api"
import { isMobileLegendsGame, isPgrGame, resolveGameName } from "@/lib/gameConfig"
import { cn } from "@/lib/utils"

function sellerLine(entry: SellerScrapeProgress) {
  switch (entry.status) {
    case "waiting":
      return entry.totalPages ? `Waiting · ${entry.totalPages} pages` : "Waiting"
    case "scraping":
      return entry.totalPages
        ? `Page ${Math.max(entry.page, 1)} of ${entry.totalPages} · ${entry.items} listings`
        : "Opening the store…"
    case "saving":
      return `Saving ${entry.items} listings…`
    case "done":
      return `Saved · ${entry.items} listings`
    case "empty":
      return entry.closed ? "Store closed on Kaleoz right now" : "No listings for this game"
    case "failed":
      return entry.error ?? "Failed"
    case "stopped":
      return entry.items > 0 ? `Stopped · ${entry.items} listings not saved` : "Stopped"
  }
}

function SellerState({ entry }: { entry: SellerScrapeProgress }) {
  if (entry.status === "scraping" || entry.status === "saving") return <Spinner className="size-4" />
  if (entry.status === "done") return <Check className="size-4 text-primary" strokeWidth={2.25} />
  if (entry.status === "failed") return <X className="size-4 text-error" strokeWidth={2.25} />
  if (entry.status === "empty" || entry.status === "stopped")
    return <Minus className="size-4 text-quiet" strokeWidth={2.25} />
  return null
}

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-foreground/10", className)}>
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}

/**
 * A scrape as it happens: the whole run on one bar, then every seller with
 * its own page count, listings found and outcome. Runs on the server, so it
 * keeps going (and keeps showing here) if the tab is closed and reopened.
 */
export function ScrapeProgress({
  job,
  percent,
  onStop,
  onDismiss,
  className,
}: {
  job: ScrapeJob
  percent: number
  onStop: () => void
  onDismiss: () => void
  className?: string
}) {
  const sellers = job.progress.sellers ?? []
  const active = job.status === "queued" || job.status === "running"
  const pagesDone = job.progress.pagesDone ?? 0
  const pagesTotal = job.progress.pagesTotal ?? 0
  const listings = sellers.reduce((sum, entry) => sum + entry.items, 0)
  const current = sellers.find((entry) => entry.status === "scraping" || entry.status === "saving")
  const finished = sellers.filter((entry) => !["waiting", "scraping", "saving"].includes(entry.status)).length

  const title = active
    ? job.status === "queued"
      ? "Starting the scrape…"
      : `Scraping ${isMobileLegendsGame(job.gameId) ? "Mobile Legends" : isPgrGame(job.gameId) ? "PGR" : resolveGameName(job.gameId)}`
    : job.status === "done"
      ? "Scrape finished"
      : job.status === "failed"
        ? "Scrape failed"
        : "Scrape stopped"

  const summary = active
    ? pagesTotal > 0
      ? `${pagesDone} of ${pagesTotal} pages · ${listings} listings · seller ${Math.min(finished + 1, sellers.length)} of ${sellers.length}`
      : `Counting pages for ${sellers.length} ${sellers.length === 1 ? "seller" : "sellers"}…`
    : `${finished} of ${sellers.length} sellers · ${listings} listings${job.error ? ` · ${job.error}` : ""}`

  return (
    <section className={cn("animate-enter w-full rounded-3xl bg-surface p-5", className)} aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg leading-7 font-medium">
            {active && <Spinner className="size-4" />}
            <span className="truncate">{title}</span>
          </h2>
          <p className="tabular text-sm leading-5 text-muted-foreground">{summary}</p>
          {job.requestedBy === "mcp" && <p className="text-xs leading-4 text-quiet">Started by your AI</p>}
        </div>
        {active ? (
          <Button variant="outline" size="sm" onClick={onStop}>
            Stop
          </Button>
        ) : (
          <Button variant="quiet" size="sm" onClick={onDismiss}>
            Close
          </Button>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <Bar value={percent} className="flex-1" />
        <span className="tabular w-10 text-right text-sm leading-5 font-medium">{percent}%</span>
      </div>

      <ul className="mt-4 space-y-1">
        {sellers.map((entry) => {
          const own =
            entry.status === "done" || entry.status === "empty"
              ? 100
              : entry.totalPages
                ? (entry.page / entry.totalPages) * 100
                : 0
          return (
            <li
              key={entry.sellerId}
              className={cn(
                // concentric: 28 − 20 is under half of 28, so it eases from 14 toward its own 24 → 15.4
                "flex items-center gap-3 rounded-[15px] px-2 py-2 transition-colors",
                entry === current && "bg-foreground/5",
              )}
            >
              <Avatar name={entry.name} className="size-8 text-xs" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm leading-5 font-medium">
                    {entry.name}
                    {entry.isNew && <span className="ml-2 text-xs text-primary">New seller</span>}
                  </span>
                  <SellerState entry={entry} />
                </div>
                <p
                  className={cn(
                    "tabular truncate text-xs leading-4",
                    entry.status === "failed" ? "text-error" : "text-muted-foreground",
                  )}
                  title={entry.error ?? undefined}
                >
                  {sellerLine(entry)}
                </p>
                {(entry.status === "scraping" || entry.status === "saving") && (
                  <Bar value={own} className="mt-1.5" />
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
