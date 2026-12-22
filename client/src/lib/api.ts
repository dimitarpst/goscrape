import type {
  CrossSellerResponse,
  DiamondItem,
  LatestSnapshotMeta,
  Seller,
  UsedOffer,
} from "@/types"

export interface SnapshotSummary {
  id: number
  sellerId: string
  gameId: string
  gameName: string | null
  label: string
  createdAt: string
}

export interface SnapshotDetail extends SnapshotSummary {
  items: DiamondItem[]
}

// ── Scrape jobs: scrapes run on the server; pages start, watch and stop them. ──

export type ScrapeJobStatus = "queued" | "running" | "done" | "failed" | "stopped"
export type SellerScrapeStatus =
  | "waiting"
  | "scraping"
  | "saving"
  | "done"
  | "empty"
  | "failed"
  | "stopped"

export interface SellerScrapeProgress {
  sellerId: string
  name: string
  status: SellerScrapeStatus
  page: number
  totalPages: number | null
  items: number
  snapshotId: number | null
  error: string | null
  /** The seller closed the store on Kaleoz for now: nothing in it can be bought. */
  closed?: boolean
  /** Found on Kaleoz's marketplace during this scrape and followed. */
  isNew?: boolean
}

export interface ScrapeJob {
  id: number
  status: ScrapeJobStatus
  gameId: string
  sellerIds: string[]
  progress: { pagesDone?: number; pagesTotal?: number; sellers?: SellerScrapeProgress[] }
  /** "web" or "mcp" (started by an AI through the connector). */
  requestedBy: string
  error: string | null
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  updatedAt: string
}

export async function startScrapeJob(gameId: string, sellerIds?: string[]) {
  const response = await fetch("/api/scrape-jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameId, sellerIds }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{ job: ScrapeJob; joined: boolean }>
}

export async function fetchCurrentScrapeJob(gameId?: string) {
  const query = gameId ? `?gameId=${encodeURIComponent(gameId)}` : ""
  const response = await fetch(`/api/scrape-jobs/current${query}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{ job: ScrapeJob | null }>
}

export async function fetchScrapeJob(id: number) {
  const response = await fetch(`/api/scrape-jobs/${id}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{ job: ScrapeJob }>
}

export async function stopScrapeJob(id: number) {
  const response = await fetch(`/api/scrape-jobs/${id}/stop`, { method: "POST" })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{ job: ScrapeJob }>
}

async function parseError(response: Response) {
  const payload = (await response.json().catch(() => null)) as {
    error?: string
  } | null
  throw new Error(payload?.error ?? `Request failed (${response.status})`)
}

export async function fetchSellers() {
  const response = await fetch("/api/sellers")
  if (!response.ok) await parseError(response)
  return response.json() as Promise<Seller[]>
}

export async function createSeller(sellerId: string, name?: string) {
  const response = await fetch("/api/sellers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sellerId, name }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<Seller>
}

export async function deleteSeller(sellerId: string) {
  const response = await fetch(`/api/sellers/${sellerId}`, { method: "DELETE" })
  if (!response.ok) await parseError(response)
}

export async function fetchSnapshots(sellerId: string, gameId?: string) {
  const query = gameId ? `?gameId=${encodeURIComponent(gameId)}` : ""
  const response = await fetch(`/api/sellers/${sellerId}/snapshots${query}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<SnapshotSummary[]>
}

/** A seller's newest scrape for a game, or null when there is none yet. */
export async function fetchLatestSnapshot(sellerId: string, gameId: string) {
  const response = await fetch(
    `/api/sellers/${sellerId}/snapshots/latest?gameId=${encodeURIComponent(gameId)}`,
  )
  if (response.status === 404) return null
  if (!response.ok) await parseError(response)
  return response.json() as Promise<SnapshotDetail>
}

export async function loadSnapshot(snapshotId: number) {
  const response = await fetch(`/api/snapshots/${snapshotId}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<SnapshotDetail>
}

export async function deleteSnapshot(snapshotId: number) {
  const response = await fetch(`/api/snapshots/${snapshotId}`, {
    method: "DELETE",
  })
  if (!response.ok) await parseError(response)
}

export async function fetchLatestSnapshots(gameId: string, sellerIds?: string[]) {
  const params = new URLSearchParams({ gameId })
  if (sellerIds?.length) params.set("sellers", sellerIds.join(","))

  const response = await fetch(`/api/sellers/latest-snapshots?${params}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<LatestSnapshotMeta[]>
}

export interface CrossCompareOptions {
  gameId: string
  sellerIds?: string[]
  snapshotMap?: Record<string, number>
  applyMlFilters?: boolean
  maxDiamonds?: number
}

export async function fetchCrossCompare(options: CrossCompareOptions) {
  const params = new URLSearchParams({ gameId: options.gameId })
  if (options.sellerIds?.length) params.set("sellers", options.sellerIds.join(","))
  if (options.snapshotMap && Object.keys(options.snapshotMap).length > 0) {
    params.set(
      "snapshotMap",
      Object.entries(options.snapshotMap)
        .map(([sellerId, snapshotId]) => `${sellerId}:${snapshotId}`)
        .join(","),
    )
  }
  if (options.applyMlFilters === false) params.set("applyMlFilters", "false")
  if (options.maxDiamonds) params.set("maxDiamonds", String(options.maxDiamonds))

  const response = await fetch(`/api/compare/cross?${params}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<CrossSellerResponse>
}

// ── One-time offers the signed-in person has used, by first top-up tier. ──

export async function fetchUsedOffers(gameId: string) {
  const response = await fetch(`/api/used-offers?gameId=${encodeURIComponent(gameId)}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<UsedOffer[]>
}

export async function markOfferUsed(offer: {
  gameId: string
  tier: number
  itemName?: string | null
  sellerName?: string | null
}) {
  const response = await fetch("/api/used-offers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(offer),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<UsedOffer>
}

export async function unmarkOfferUsed(gameId: string, tier: number) {
  const response = await fetch(`/api/used-offers/${encodeURIComponent(gameId)}/${tier}`, {
    method: "DELETE",
  })
  if (!response.ok) await parseError(response)
}

export async function fetchSnapshotsForPicker(sellerId: string, gameId: string) {
  return fetchSnapshots(sellerId, gameId)
}

export interface AccessInfo {
  canManage: boolean
  email: string | null
  turnstileSiteKey: string | null
}

export async function fetchAccess() {
  const response = await fetch("/api/access")
  if (!response.ok) await parseError(response)
  return response.json() as Promise<AccessInfo>
}

export async function requestSignInEmail(email: string, captcha: string | null) {
  const response = await fetch("/api/auth/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, captcha }),
  })
  if (!response.ok) await parseError(response)
}

export async function createSession(token: string) {
  const response = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{ ok: true; email: string }>
}

export async function signOut() {
  const response = await fetch("/api/auth/signout", { method: "POST" })
  if (!response.ok) await parseError(response)
}
