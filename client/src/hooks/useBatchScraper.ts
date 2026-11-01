import { useCallback, useEffect, useRef, useState } from "react"
import { saveSnapshot } from "@/lib/api"
import { scrapeSellerPage } from "@/lib/scrape"
import { fetchSellerMeta } from "@/lib/sellers"
import type { DiamondItem, ScrapeStatus } from "@/types"

export interface BatchScrapeTarget {
  sellerId: string
  sellerName: string
}

export function useBatchScraper(gameId: string, gameName: string) {
  const [status, setStatus] = useState<ScrapeStatus>("idle")
  const [currentSellerIndex, setCurrentSellerIndex] = useState(0)
  const [sellerCount, setSellerCount] = useState(0)
  const [currentSellerName, setCurrentSellerName] = useState("")
  const [currentPage, setCurrentPage] = useState(1)
  const [currentSellerTotalPages, setCurrentSellerTotalPages] = useState(1)
  const [completedPages, setCompletedPages] = useState(0)
  const [totalPagesAll, setTotalPagesAll] = useState(0)
  const [itemCount, setItemCount] = useState(0)
  const [runId, setRunId] = useState(0)

  const abortRef = useRef<AbortController | null>(null)
  const pausedRef = useRef(false)
  const stoppedRef = useRef(false)
  const resumeRef = useRef<{
    targets: BatchScrapeTarget[]
    sellerIndex: number
    page: number
    pagesPerSeller: number[]
  } | null>(null)

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const runBatch = useCallback(
    async (
      targets: BatchScrapeTarget[],
      startSellerIndex: number,
      startPage: number,
      pagesPerSeller?: number[],
    ) => {
      const metas = pagesPerSeller
        ? pagesPerSeller.map((totalPages, index) => ({
            sellerId: targets[index].sellerId,
            totalPages,
          }))
        : await Promise.all(
            targets.map(async (target) => {
              // A seller without this game is skipped instead of failing the run.
              const totalPages = await fetchSellerMeta(target.sellerId, gameId)
                .then((meta) => meta.totalPages)
                .catch(() => 0)
              return { sellerId: target.sellerId, totalPages }
            }),
          )

      const totalPages = metas.reduce((sum, meta) => sum + meta.totalPages, 0)
      setTotalPagesAll(totalPages)
      setSellerCount(targets.length)

      let pagesDoneBeforeCurrentSeller = metas
        .slice(0, startSellerIndex)
        .reduce((sum, meta) => sum + meta.totalPages, 0)

      for (let sellerIndex = startSellerIndex; sellerIndex < targets.length; sellerIndex++) {
        const target = targets[sellerIndex]
        const sellerTotalPages = metas[sellerIndex].totalPages
        let sellerItems: DiamondItem[] = []
        const startAtPage = sellerIndex === startSellerIndex ? startPage : 1

        setCurrentSellerIndex(sellerIndex)
        setCurrentSellerName(target.sellerName)
        setCurrentSellerTotalPages(sellerTotalPages)

        for (let page = startAtPage; page <= sellerTotalPages; page++) {
          if (stoppedRef.current) {
            setStatus("stopped")
            resumeRef.current = {
              targets,
              sellerIndex,
              page,
              pagesPerSeller: metas.map((meta) => meta.totalPages),
            }
            return
          }

          if (pausedRef.current) {
            setStatus("paused")
            setCurrentPage(page)
            resumeRef.current = {
              targets,
              sellerIndex,
              page,
              pagesPerSeller: metas.map((meta) => meta.totalPages),
            }
            return
          }

          setCurrentPage(page)
          setStatus("running")
          setCompletedPages(pagesDoneBeforeCurrentSeller + page - 1)

          abortRef.current?.abort()
          const controller = new AbortController()
          abortRef.current = controller

          try {
            const result = await scrapeSellerPage(
              target.sellerId,
              gameId,
              page,
              controller.signal,
            )
            sellerItems = [...sellerItems, ...result.items]
            setItemCount(sellerItems.length)
            setCompletedPages(pagesDoneBeforeCurrentSeller + page)
          } catch (error) {
            if ((error as Error).name === "AbortError") return
            console.error(
              `Error scraping ${target.sellerName} page ${page}`,
              error,
            )
          }
        }

        pagesDoneBeforeCurrentSeller += sellerTotalPages

        if (sellerItems.length > 0) {
          await saveSnapshot(
            target.sellerId,
            sellerItems,
            gameId,
            gameName,
          )
        }
      }

      resumeRef.current = null
      setStatus("complete")
      setCompletedPages(totalPages)
      setCurrentPage(totalPages + 1)
    },
    [gameId, gameName],
  )

  const start = useCallback(
    async (targets: BatchScrapeTarget[]) => {
      if (targets.length === 0) return

      abortRef.current?.abort()
      pausedRef.current = false
      stoppedRef.current = false
      resumeRef.current = null
      setCurrentSellerIndex(0)
      setCurrentPage(1)
      setCompletedPages(0)
      setTotalPagesAll(0)
      setItemCount(0)
      setRunId((value) => value + 1)

      await runBatch(targets, 0, 1)
    },
    [runBatch],
  )

  const pause = useCallback(() => {
    pausedRef.current = true
    setStatus("paused")
  }, [])

  const resume = useCallback(() => {
    if (!resumeRef.current) return

    pausedRef.current = false
    const { targets, sellerIndex, page, pagesPerSeller } = resumeRef.current
    void runBatch(targets, sellerIndex, page, pagesPerSeller)
  }, [runBatch])

  const stop = useCallback(() => {
    stoppedRef.current = true
    pausedRef.current = false
    abortRef.current?.abort()
    resumeRef.current = null
    setStatus("stopped")
    setCurrentSellerIndex(0)
    setCurrentPage(1)
    setCompletedPages(0)
    setTotalPagesAll(0)
    setItemCount(0)
    setCurrentSellerName("")
  }, [])

  const progress =
    status === "complete"
      ? 100
      : totalPagesAll === 0
        ? 0
        : Math.round((completedPages / totalPagesAll) * 100)

  return {
    status,
    currentSellerIndex,
    sellerCount,
    currentSellerName,
    currentPage,
    currentSellerTotalPages,
    completedPages,
    totalPagesAll,
    itemCount,
    progress,
    runId,
    start,
    pause,
    resume,
    stop,
    isComplete: status === "complete",
    isRunning: status === "running",
    isPaused: status === "paused",
  }
}
