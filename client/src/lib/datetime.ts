export function parseSnapshotLabel(label: string) {
  const match = label.match(
    /^(\d{2})-(\d{2})-(\d{4})\s*:\s*(\d{2})[-:](\d{2})(?:[-:](\d{2}))?$/,
  )
  if (!match) return null

  const [, dd, mm, yyyy, hh, min, sec] = match
  const date = new Date(
    Number(yyyy),
    Number(mm) - 1,
    Number(dd),
    Number(hh),
    Number(min),
    Number(sec ?? 0),
  )

  return Number.isNaN(date.getTime()) ? null : date
}

export function resolveSnapshotDate(createdAt: string, label?: string) {
  if (label) {
    const fromLabel = parseSnapshotLabel(label)
    if (fromLabel) return fromLabel
  }

  const fromCreated = new Date(createdAt)
  if (!Number.isNaN(fromCreated.getTime())) return fromCreated
  return null
}

/** "3 Oct, 14:20", with the year only when it is not this year. */
export function formatSnapshotShort(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (!date) return label ?? createdAt

  const sameYear = date.getFullYear() === new Date().getFullYear()
  const day = date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  })
  const time = date.toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" })
  return `${day}, ${time}`
}

/** "just now", "5 min ago", "2 h ago", "yesterday", "3 days ago"… */
export function formatRelative(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (!date) return ""

  const diffMs = Date.now() - date.getTime()
  const minutes = Math.round(diffMs / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`

  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`

  const days = Math.round(hours / 24)
  if (days === 1) return "yesterday"
  if (days < 7) return `${days} days ago`
  if (days < 30) return `${Math.round(days / 7)} wk ago`
  if (days < 365) return `${Math.round(days / 30)} mo ago`
  return `${Math.round(days / 365)} yr ago`
}

export function snapshotSortTime(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (date) return date.getTime()
  const fallback = new Date(createdAt).getTime()
  return Number.isNaN(fallback) ? 0 : fallback
}
