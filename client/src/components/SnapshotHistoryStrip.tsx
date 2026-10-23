import { CalendarClock, Clock, History, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/context/AccessContext"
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
  deletingId: string | null
  onSelect: (id: string) => void
  onDelete: (id: string) => void
}

export function SnapshotHistoryStrip({
  snapshots,
  selectedId,
  loadingId,
  deletingId,
  onSelect,
  onDelete,
}: SnapshotHistoryStripProps) {
  const { canManage } = useAccess()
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
        Pick one to browse past deals. Select an entry to view or delete it.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {sorted.map((snapshot) => {
          const parts = formatSnapshotParts(snapshot.createdAt, snapshot.label)
          const id = String(snapshot.id)
          const isSelected = selectedId === id
          const isLoading = loadingId === id
          const isDeleting = deletingId === id

          return (
            <div
              key={snapshot.id}
              className={`relative rounded-2xl ${
                isSelected ? "ring-2 ring-primary/30" : ""
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(id)}
                disabled={Boolean(loadingId) || Boolean(deletingId)}
                className={`relative flex w-full flex-col rounded-2xl border p-4 pt-8 text-left transition-colors ${
                  isSelected
                    ? "border-primary/60 bg-primary/10 pb-14"
                    : "border-border/70 bg-card/60 hover:border-primary/30 hover:bg-card"
                } ${isLoading || isDeleting ? "opacity-70" : ""}`}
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
                {isDeleting
                  ? "Deleting…"
                  : isLoading
                    ? "Loading…"
                    : formatRelativeSnapshot(snapshot.createdAt, snapshot.label)}
              </span>
              </button>

              {isSelected && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="absolute bottom-3 right-3 gap-1.5"
                  disabled={!canManage || Boolean(loadingId) || Boolean(deletingId)}
                  onClick={() => onDelete(id)}
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
