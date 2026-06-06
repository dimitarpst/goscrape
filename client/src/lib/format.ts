export function formatDiamonds(value: string) {
  const parsed = Number.parseInt(value, 10)
  if (Number.isNaN(parsed)) return value
  return parsed.toLocaleString("en-US")
}

export function formatEuro(value: string, digits = 2) {
  const parsed = Number.parseFloat(value)
  if (Number.isNaN(parsed)) return `€${value}`
  return `€${parsed.toFixed(digits)}`
}

export function formatPpd(value: string) {
  const parsed = Number.parseFloat(value)
  if (Number.isNaN(parsed)) return value
  if (parsed >= 0.01) return `€${parsed.toFixed(4)}`
  return `€${parsed.toFixed(6)}`
}

export function parsePpd(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed
}
