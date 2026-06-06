import { Pause, Play, Square, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { ScrapeStatus } from "@/types"

interface ScraperControlsProps {
  status: ScrapeStatus
  currentPage: number
  totalPages: number
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onStop: () => void
  onSave: () => void
  canSave: boolean
}

export function ScraperControls({
  status,
  currentPage,
  totalPages,
  onStart,
  onPause,
  onResume,
  onStop,
  onSave,
  canSave,
}: ScraperControlsProps) {
  const isRunning = status === "running"
  const isPaused = status === "paused"
  const isActive = isRunning || isPaused

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={onStart} disabled={isActive} className="gap-2">
        <Zap className="size-4" />
        Start Scraping
      </Button>

      {isPaused ? (
        <Button variant="secondary" onClick={onResume} className="gap-2">
          <Play className="size-4" />
          Resume
        </Button>
      ) : (
        <Button
          variant="secondary"
          onClick={onPause}
          disabled={!isRunning}
          className="gap-2"
        >
          <Pause className="size-4" />
          Pause
        </Button>
      )}

      <Button
        variant="destructive"
        onClick={onStop}
        disabled={!isActive}
        className="gap-2"
      >
        <Square className="size-4" />
        Stop
      </Button>

      <Button variant="outline" onClick={onSave} disabled={!canSave}>
        Save Snapshot
      </Button>

      {isActive && (
        <p className="text-sm text-muted-foreground">
          Page {Math.min(currentPage, totalPages)} of {totalPages}
        </p>
      )}
    </div>
  )
}
