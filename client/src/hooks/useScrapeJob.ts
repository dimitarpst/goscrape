import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  fetchCurrentScrapeJob,
  fetchScrapeJob,
  startScrapeJob,
  stopScrapeJob,
  type ScrapeJob,
} from "@/lib/api"

const POLL_MS = 1500

export function isJobActive(job: ScrapeJob | null | undefined) {
  return job?.status === "queued" || job?.status === "running"
}

function announce(job: ScrapeJob) {
  const sellers = job.progress.sellers ?? []
  const saved = sellers.filter((entry) => entry.status === "done").length
  if (job.status === "done") {
    const found = sellers.filter((entry) => entry.isNew).map((entry) => entry.name)
    toast.success(job.error ? `Scrape finished · ${job.error}` : `Scrape finished · ${saved} of ${sellers.length} saved`, {
      description: found.length > 0 ? `New ${found.length === 1 ? "seller" : "sellers"}: ${found.join(", ")}` : undefined,
    })
  } else if (job.status === "failed") {
    toast.error("Scrape failed", { description: job.error ?? undefined })
  } else if (job.status === "stopped") {
    toast("Scrape stopped")
  }
}

/**
 * Scrapes run on the server as jobs. This starts one, follows its live
 * progress, and also picks up a scrape already running elsewhere: another tab,
 * or an AI through the MCP connector. `finishedId` changes whenever a watched
 * scrape ends, so pages know to reload their prices.
 */
export function useScrapeJob(gameId: string) {
  const [job, setJob] = useState<ScrapeJob | null>(null)
  const [finishedId, setFinishedId] = useState(0)
  const [starting, setStarting] = useState(false)
  const announced = useRef(new Set<number>())

  // On arrival, show a scrape that is already under way.
  useEffect(() => {
    let ignore = false
    fetchCurrentScrapeJob(gameId)
      .then(({ job: current }) => {
        if (!ignore && isJobActive(current)) setJob(current)
      })
      .catch(() => {
        // No progress panel is fine; the page still works.
      })
    return () => {
      ignore = true
    }
  }, [gameId])

  const active = isJobActive(job)
  const jobId = job?.id ?? null

  // Follow the job until it ends.
  useEffect(() => {
    if (!active || jobId === null) return
    let ignore = false
    const timer = window.setInterval(() => {
      fetchScrapeJob(jobId)
        .then(({ job: next }) => {
          if (ignore) return
          setJob(next)
          if (!isJobActive(next) && !announced.current.has(next.id)) {
            announced.current.add(next.id)
            setFinishedId(next.id)
            announce(next)
          }
        })
        .catch(() => {
          // A missed poll is retried on the next tick.
        })
    }, POLL_MS)
    return () => {
      ignore = true
      window.clearInterval(timer)
    }
  }, [active, jobId])

  const start = useCallback(
    async (sellerIds?: string[]) => {
      setStarting(true)
      try {
        const { job: started, joined } = await startScrapeJob(gameId, sellerIds)
        setJob(started)
        if (joined) toast("A scrape is already running. Showing it here.")
      } catch (error) {
        toast.error("Could not start the scrape", { description: (error as Error).message })
      } finally {
        setStarting(false)
      }
    },
    [gameId],
  )

  const stop = useCallback(async () => {
    if (jobId === null) return
    try {
      const { job: stopped } = await stopScrapeJob(jobId)
      setJob(stopped)
    } catch (error) {
      toast.error("Could not stop the scrape", { description: (error as Error).message })
    }
  }, [jobId])

  const dismiss = useCallback(() => setJob(null), [])

  const pagesDone = job?.progress.pagesDone ?? 0
  const pagesTotal = job?.progress.pagesTotal ?? 0
  const percent =
    job?.status === "done" ? 100 : pagesTotal > 0 ? Math.min(100, Math.round((pagesDone / pagesTotal) * 100)) : 0

  return { job, active, starting, percent, finishedId, start, stop, dismiss }
}
