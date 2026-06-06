import { useCallback, useEffect, useRef, useState } from "react"
import { fetchSellerMeta } from "@/lib/sellers"
import type { DiamondItem, ScrapeStatus } from "@/types"

const API_URL = "/scrapePage"

export function useScraper(sellerId: string, enabled: boolean) {
  const [data, setData] = useState<DiamondItem[]>([])
  const [status, setStatus] = useState<ScrapeStatus>("idle")
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const abortRef = useRef<AbortController | null>(null)
  const pausedRef = useRef(false)
  const stoppedRef = useRef(false)

  useEffect(() => {
    if (!enabled) return

    fetchSellerMeta(sellerId)
      .then((meta) => setTotalPages(meta.totalPages))
      .catch(() => setTotalPages(1))
  }, [sellerId, enabled])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const scrapePage = useCallback(
    async (page: number) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller

      const response = await fetch(
        `${API_URL}?sellerId=${sellerId}&page=${page}`,
        { signal: controller.signal },
      )

      if (!response.ok) {
        throw new Error(`Failed to scrape page ${page}`)
      }

      const payload = (await response.json()) as {
        page: number
        totalPages: number
        items: Omit<DiamondItem, "page">[]
      }

      setTotalPages(payload.totalPages)

      return payload.items.map((item) => ({
        ...item,
        page: payload.page,
      }))
    },
    [sellerId],
  )

  const runScrapeLoop = useCallback(
    async (startPage: number, pagesToScrape = totalPages) => {
      let page = startPage

      while (page <= pagesToScrape) {
        if (stoppedRef.current) {
          setStatus("stopped")
          return
        }

        if (pausedRef.current) {
          setStatus("paused")
          setCurrentPage(page)
          return
        }

        setCurrentPage(page)
        setStatus("running")

        try {
          const items = await scrapePage(page)
          setData((prev) => [...prev, ...items])
        } catch (error) {
          if ((error as Error).name === "AbortError") return
          console.error(`Error fetching page ${page}`, error)
        }

        page += 1
      }

      setStatus("complete")
      setCurrentPage(pagesToScrape + 1)
    },
    [scrapePage, totalPages],
  )

  const start = useCallback(async () => {
    abortRef.current?.abort()
    pausedRef.current = false
    stoppedRef.current = false
    setData([])
    setCurrentPage(1)

    try {
      const meta = await fetchSellerMeta(sellerId)
      setTotalPages(meta.totalPages)
      void runScrapeLoop(1, meta.totalPages)
    } catch {
      void runScrapeLoop(1)
    }
  }, [runScrapeLoop, sellerId])

  const pause = useCallback(() => {
    pausedRef.current = true
    setStatus("paused")
  }, [])

  const resume = useCallback(() => {
    pausedRef.current = false
    void runScrapeLoop(currentPage)
  }, [currentPage, runScrapeLoop])

  const stop = useCallback(() => {
    stoppedRef.current = true
    pausedRef.current = false
    abortRef.current?.abort()
    setData([])
    setCurrentPage(1)
    setStatus("stopped")
  }, [])

  return {
    data,
    status,
    currentPage,
    totalPages,
    start,
    pause,
    resume,
    stop,
    isComplete: status === "complete",
    isRunning: status === "running",
    isPaused: status === "paused",
  }
}
