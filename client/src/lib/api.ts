import type { DiamondItem, Seller } from "@/types"

export interface SnapshotSummary {
  id: number
  sellerId: string
  label: string
  createdAt: string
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

export async function fetchSnapshots(sellerId: string) {
  const response = await fetch(`/api/sellers/${sellerId}/snapshots`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<SnapshotSummary[]>
}

export async function saveSnapshot(sellerId: string, items: DiamondItem[]) {
  const response = await fetch(`/api/sellers/${sellerId}/snapshots`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{
    id: number
    label: string
    createdAt: string
    itemCount: number
  }>
}

export async function loadSnapshot(snapshotId: number) {
  const response = await fetch(`/api/snapshots/${snapshotId}`)
  if (!response.ok) await parseError(response)
  const payload = (await response.json()) as { items: DiamondItem[] }
  return payload.items
}
