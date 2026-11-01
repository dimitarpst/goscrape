import type {
  CrossSellerResponse,
  DiamondItem,
  LatestSnapshotMeta,
  Seller,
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

export async function saveSnapshot(
  sellerId: string,
  items: DiamondItem[],
  gameId: string,
  gameName?: string,
) {
  const response = await fetch(`/api/sellers/${sellerId}/snapshots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items, gameId, gameName }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{
    id: number
    label: string
    gameId: string
    gameName: string | null
    createdAt: string
    itemCount: number
  }>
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

export async function createSession(accessToken: string) {
  const response = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accessToken }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{ ok: true; email: string }>
}

export async function signOut() {
  const response = await fetch("/api/auth/signout", { method: "POST" })
  if (!response.ok) await parseError(response)
}
