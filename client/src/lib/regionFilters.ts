import type { DiamondItem } from "@/types"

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
]

export function isGlobalListing(itemName: string) {
  const upper = itemName.toUpperCase()

  if (upper.includes("GLOBAL EXCEPT")) return true
  if (upper.includes("(GL)")) return true
  if (/\bNO\s+INDONESIA\b/.test(upper)) return true
  if (/\bNO\s+MALAYSIA\b/.test(upper)) return true

  return !REGIONAL_ONLY_PATTERNS.some((pattern) => pattern.test(itemName))
}

export function filterGlobalItems(items: DiamondItem[]) {
  return items.filter((item) => isGlobalListing(item.itemName))
}

export function countHiddenRegionalItems(items: DiamondItem[]) {
  return items.length - filterGlobalItems(items).length
}
