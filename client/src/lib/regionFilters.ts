import type { DiamondItem } from "@/types"

// Mirrors ../../../filters.js: keep the two in step.
const REGIONAL_ONLY_PATTERNS = [
  /\bINDONESIA\s+OK\b/i,
  /\bINDONESIA\s+ONLY\b/i,
  /\(\s*INDONESIA\b/i,
  /\bMALAYSIA\s+ONLY\b/i,
  /\(\s*MALAYSIA\b/i,
  /\bMALAYSIA\b/i,
  /\bSINGAPORE\b/i,
  /\bPHILIPPINES?\b/i,
  /\bVIETNAM\b/i,
  /\bRUSSIA(N)?\b/i,
  // Kaleoz's other Top Up regions, and countries sellers name in their titles (December 2026 redesign).
  /\bTHAILAND\b/i,
  /\bUNITED\s+STATES\b|\bAMERICA\b|\bUSA\b/i,
  /\bBRA[SZ]IL\b/i,
  /\bTURKEY\b/i,
  /\bMYANMAR\b/i,
  /\bCAMBODIA\b/i,
]

export function isGlobalListing(itemName: string) {
  const upper = itemName.toUpperCase()

  if (upper.includes("GLOBAL EXCEPT")) return true
  if (upper.includes("(GL)")) return true
  if (/\bNO\s+INDONESIA\b/.test(upper)) return true
  if (/\bNO\s+MALAYSIA\b/.test(upper)) return true
  if (/\bNOT\s+SUPPORT/.test(upper)) return true
  if (/\bALL\s+REGIONS?\b/.test(upper)) return true

  return !REGIONAL_ONLY_PATTERNS.some((pattern) => pattern.test(itemName))
}

/**
 * Whether an offer works on a global account. Scrapes since Kaleoz's December 2026 redesign record each pack's region
 * ("Global", "Global 2", "Indonesia", …); older ones only have the listing's name to go by.
 */
export function isGlobalItem(item: Pick<DiamondItem, "itemName" | "region">) {
  if (item.region) return /^global\b/i.test(item.region)
  return isGlobalListing(item.itemName)
}

export function filterGlobalItems<T extends Pick<DiamondItem, "itemName" | "region">>(items: T[]) {
  return items.filter(isGlobalItem)
}

export function countHiddenRegionalItems(items: DiamondItem[]) {
  return items.length - filterGlobalItems(items).length
}
