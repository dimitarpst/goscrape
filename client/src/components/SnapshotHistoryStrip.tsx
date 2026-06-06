import { CalendarClock, Clock, History } from "lucide-react"
import type { SnapshotSummary } from "@/lib/api"
import {
  formatRelativeSnapshot,
  formatSnapshotParts,
  snapshotSortTime,
} from "@/lib/datetime"

interface SnapshotHistoryStripProps {
  snapshots: SnapshotSummary[]
  selectedId: string | null
  loadingId: string | null
  onSelect: (id: string) => void
}

export function SnapshotHistoryStrip({
  snapshots,
  selectedId,
  loadingId,
  onSelect,
}: SnapshotHistoryStripProps) {
  const sorted = [...snapshots].sort(
    (a, b) =>
      snapshotSortTime(b.createdAt, b.label) -
      snapshotSortTime(a.createdAt, a.label),
  )

  return (
    <div className="rounded-3xl border border-border/70 bg-card/40 p-5">
      <div className="flex items-center gap-2">
        <History className="size-4 text-primary/80" />
        <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
          Saved scrapes
        </p>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Pick one to browse past deals without scraping again.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {sorted.map((snapshot) => {
          const parts = formatSnapshotParts(snapshot.createdAt, snapshot.label)
          const id = String(snapshot.id)
          const isSelected = selectedId === id
          const isLoading = loadingId === id

          return (
            <button
              key={snapshot.id}
              type="button"
              onClick={() => onSelect(id)}
              disabled={Boolean(loadingId)}
              className={`relative flex flex-col rounded-2xl border p-4 pt-8 text-left transition-colors ${
                isSelected
                  ? "border-primary/60 bg-primary/10 ring-2 ring-primary/30"
                  : "border-border/70 bg-card/60 hover:border-primary/30 hover:bg-card"
              } ${isLoading ? "opacity-70" : ""}`}
            >
              {isSelected && (
                <span className="absolute top-2 right-2 rounded-full bg-primary px-2 py-0.5 font-mono text-[10px] tracking-wider text-primary-foreground uppercase">
                  Viewing
                </span>
              )}

              <span className="font-display text-3xl font-bold leading-none">
                {parts.dayLabel}
              </span>
              <span className="mt-2 flex items-center gap-1.5 text-sm text-foreground/90">
                <CalendarClock className="size-3.5 text-muted-foreground" />
                {parts.monthYear}
              </span>
              <span className="mt-1 flex items-center gap-1.5 text-sm font-medium text-primary">
                <Clock className="size-3.5" />
                {parts.time}
              </span>
              <span className="mt-3 text-xs text-muted-foreground">
                {isLoading
                  ? "Loading…"
                  : formatRelativeSnapshot(snapshot.createdAt, snapshot.label)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
