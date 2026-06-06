function ordinal(day: number) {
  if (day >= 11 && day <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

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

export function formatSnapshotLong(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (!date) return label ?? createdAt

  const day = date.getDate()
  const month = date.toLocaleString("en-GB", { month: "long" })
  const year = date.getFullYear()
  const time = date.toLocaleString("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })

  return `${ordinal(day)} of ${month} ${year} at ${time}`
}

export function formatSnapshotParts(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (!date) {
    return {
      dayLabel: label ?? "—",
      monthYear: "",
      time: "",
      long: label ?? createdAt,
    }
  }

  const day = date.getDate()
  const month = date.toLocaleString("en-GB", { month: "long" })
  const year = date.getFullYear()
  const time = date.toLocaleString("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })

  return {
    dayLabel: ordinal(day),
    monthYear: `${month} ${year}`,
    time,
    long: `${ordinal(day)} of ${month} ${year} at ${time}`,
  }
}

export function formatRelativeSnapshot(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (!date) return ""

  const diffMs = Date.now() - date.getTime()
  if (diffMs < 0) return "Upcoming"

  const diffMinutes = Math.round(diffMs / 60_000)
  if (diffMinutes < 1) return "Just now"
  if (diffMinutes < 60) return `${diffMinutes} min ago`

  const diffHours = Math.round(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} hr ago`

  const diffDays = Math.round(diffHours / 24)
  if (diffDays === 1) return "Yesterday"
  if (diffDays < 7) return `${diffDays} days ago`
  if (diffDays < 30) return `${Math.round(diffDays / 7)} wk ago`
  if (diffDays < 365) return `${Math.round(diffDays / 30)} mo ago`
  return `${Math.round(diffDays / 365)} yr ago`
}

export function snapshotSortTime(createdAt: string, label?: string) {
  const date = resolveSnapshotDate(createdAt, label)
  if (date) return date.getTime()
  const fallback = new Date(createdAt).getTime()
  return Number.isNaN(fallback) ? 0 : fallback
}
