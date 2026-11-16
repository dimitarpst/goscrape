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

/** Price per diamond or RC. Four decimals is enough to tell sellers apart. */
export function formatPpd(value: string) {
  const parsed = Number.parseFloat(value)
  if (Number.isNaN(parsed)) return value
  return `€${parsed.toFixed(4)}`
}

/** The same value turned around: how many diamonds or RC one euro buys. */
export function formatUnitsPerEuro(value: string) {
  const parsed = Number.parseFloat(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return value
  const units = 1 / parsed
  const digits = units < 10 ? 2 : units < 1000 ? 1 : 0
  return units.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function parsePpd(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed
}

export function parseQuantity(value: string) {
  const parsed = Number.parseInt(value, 10)
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed
}
