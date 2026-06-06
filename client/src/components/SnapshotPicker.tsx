import { useState } from "react"
import { ArrowLeftRight, CalendarClock, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { SnapshotSummary } from "@/lib/api"
import {
  formatRelativeSnapshot,
  formatSnapshotParts,
} from "@/lib/datetime"

type PickerSlot = "then" | "now"

interface SnapshotPickerProps {
  snapshots: SnapshotSummary[]
  thenId: string
  nowId: string
  onThenChange: (id: string) => void
  onNowChange: (id: string) => void
}

function SelectedSnapshotCard({
  title,
  snapshot,
  accent,
}: {
  title: string
  snapshot: SnapshotSummary | undefined
  accent: "then" | "now"
}) {
  const parts = snapshot
    ? formatSnapshotParts(snapshot.createdAt, snapshot.label)
    : null

  return (
    <div
      className={`rounded-3xl border p-5 ${
        accent === "now"
          ? "border-primary/50 bg-primary/5 shadow-[0_0_40px_-16px_color-mix(in_srgb,#ff7670_50%,transparent)]"
          : "border-border/80 bg-muted/20"
      }`}
    >
      <p className="font-mono text-[10px] tracking-[0.3em] text-muted-foreground uppercase">
        {title}
      </p>
      {parts ? (
        <div className="mt-4 space-y-2">
          <p className="font-display text-xl font-bold leading-snug break-words sm:text-2xl">
            {parts.long}
          </p>
          {snapshot && (
            <p className="text-sm text-muted-foreground">
              {formatRelativeSnapshot(snapshot.createdAt, snapshot.label)}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 text-muted-foreground">Pick a scrape below</p>
      )}
    </div>
  )
}

function SnapshotTile({
  snapshot,
  role,
  activeSlot,
  onSelect,
}: {
  snapshot: SnapshotSummary
  role: "then" | "now" | null
  activeSlot: PickerSlot
  onSelect: (id: string, slot: PickerSlot) => void
}) {
  const parts = formatSnapshotParts(snapshot.createdAt, snapshot.label)
  const id = String(snapshot.id)
  const isThen = role === "then"
  const isNow = role === "now"

  return (
    <button
      type="button"
      onClick={() => onSelect(id, activeSlot)}
      className={`group relative flex w-full flex-col rounded-2xl border p-4 pt-8 text-left transition-colors ${
        isNow
          ? "border-primary/60 bg-primary/10 ring-2 ring-primary/30"
          : isThen
            ? "border-amber-500/40 bg-amber-500/5 ring-2 ring-amber-500/20"
            : "border-border/70 bg-card/60 hover:border-primary/30 hover:bg-card"
      }`}
    >
      {(isThen || isNow) && (
        <span
          className={`absolute top-2 right-2 rounded-full px-2 py-0.5 font-mono text-[10px] tracking-wider uppercase ${
            isNow
              ? "bg-primary text-primary-foreground"
              : "bg-amber-500/90 text-black"
          }`}
        >
          {isNow ? "Now" : "Then"}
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
        {formatRelativeSnapshot(snapshot.createdAt, snapshot.label)}
      </span>
    </button>
  )
}

export function SnapshotPicker({
  snapshots,
  thenId,
  nowId,
  onThenChange,
  onNowChange,
}: SnapshotPickerProps) {
  const [activeSlot, setActiveSlot] = useState<PickerSlot>("now")

  const thenSnapshot = snapshots.find((s) => String(s.id) === thenId)
  const nowSnapshot = snapshots.find((s) => String(s.id) === nowId)

  const handleSelect = (id: string, slot: PickerSlot) => {
    if (slot === "then") {
      onThenChange(id)
      if (id === nowId) onNowChange("")
    } else {
      onNowChange(id)
      if (id === thenId) onThenChange("")
    }
  }

  const swap = () => {
    onThenChange(nowId)
    onNowChange(thenId)
  }

  const roleFor = (id: string) => {
    if (id === thenId) return "then" as const
    if (id === nowId) return "now" as const
    return null
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-stretch">
        <SelectedSnapshotCard
          title="Then · baseline"
          snapshot={thenSnapshot}
          accent="then"
        />

        <div className="flex items-center justify-center">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-full"
            onClick={swap}
            disabled={!thenId || !nowId}
            title="Swap snapshots"
          >
            <ArrowLeftRight className="size-4" />
          </Button>
        </div>

        <SelectedSnapshotCard
          title="Now · latest"
          snapshot={nowSnapshot}
          accent="now"
        />
      </div>

      <div className="overflow-hidden rounded-3xl border border-border/70 bg-card/40 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
              Pick from history
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Newest scrapes first
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={activeSlot === "then" ? "default" : "outline"}
              className={
                activeSlot === "then" ? "bg-amber-600 hover:bg-amber-600/90" : ""
              }
              onClick={() => setActiveSlot("then")}
            >
              Set baseline
            </Button>
            <Button
              type="button"
              size="sm"
              variant={activeSlot === "now" ? "default" : "outline"}
              onClick={() => setActiveSlot("now")}
            >
              Set latest
            </Button>
          </div>
        </div>

        <p className="mt-2 text-sm text-muted-foreground">
          Click a scrape to assign it as{" "}
          <span className="font-medium text-foreground">
            {activeSlot === "then" ? "your baseline (Then)" : "your latest (Now)"}
          </span>
          .
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {snapshots.map((snapshot) => (
            <SnapshotTile
              key={snapshot.id}
              snapshot={snapshot}
              role={roleFor(String(snapshot.id))}
              activeSlot={activeSlot}
              onSelect={handleSelect}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
