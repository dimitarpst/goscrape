import type { DiamondItem } from "@/types"
import {
  DEFAULT_GAME_ID,
  ML_DEFAULT_MAX_DIAMONDS,
  ML_EXPANDED_MAX_DIAMONDS,
} from "@/types"

export function parseDiamondCount(value: string) {
  const parsed = Number.parseInt(value, 10)
  return Number.isNaN(parsed) ? null : parsed
}

export function filterMobileLegendsItems(
  items: DiamondItem[],
  showUpToExpandedMax: boolean,
) {
  const limit = showUpToExpandedMax
    ? ML_EXPANDED_MAX_DIAMONDS
    : ML_DEFAULT_MAX_DIAMONDS

  return items.filter((item) => {
    const diamonds = parseDiamondCount(item.diamonds)
    if (diamonds === null) return true
    return diamonds <= limit
  })
}

export function countHiddenMlItems(
  items: DiamondItem[],
  showUpToExpandedMax: boolean,
) {
  return items.length - filterMobileLegendsItems(items, showUpToExpandedMax).length
}

export function isMobileLegendsGame(gameId: string) {
  return gameId === DEFAULT_GAME_ID
}
