import { DEFAULT_GAME_ID, DEFAULT_GAME_NAME } from "@/types"

export const PGR_GAME_ID = "525"
export const PGR_GAME_NAME = "Punishing: Gray Raven"

export const ML_DIAMOND_ICON = "/currencies/ml-diamond.png"
export const PGR_RAINBOW_CARD_ICON = "/currencies/pgr-rainbow-card.png"

export function getGameCurrencyIconUrl(gameId: string): string | null {
  if (isMobileLegendsGame(gameId)) return ML_DIAMOND_ICON
  if (isPgrGame(gameId)) return PGR_RAINBOW_CARD_ICON
  return null
}

export function isMobileLegendsGame(gameId: string) {
  return gameId === DEFAULT_GAME_ID
}

export function isPgrGame(gameId: string) {
  return gameId === PGR_GAME_ID
}

export interface GameCurrencyLabels {
  quantityLabel: string
  quantityPlural: string
  perUnitLabel: string
  sortBestLabel: string
  sortWorstLabel: string
  sortMostLabel: string
  sortFewestLabel: string
}

export function getGameCurrencyLabels(gameId: string): GameCurrencyLabels {
  if (isMobileLegendsGame(gameId)) {
    return {
      quantityLabel: "Diamonds",
      quantityPlural: "diamonds",
      perUnitLabel: "Per diamond",
      sortBestLabel: "Best €/diamond",
      sortWorstLabel: "Worst €/diamond",
      sortMostLabel: "Most diamonds",
      sortFewestLabel: "Fewest diamonds",
    }
  }

  if (isPgrGame(gameId)) {
    return {
      quantityLabel: "RC",
      quantityPlural: "RC",
      perUnitLabel: "Per RC",
      sortBestLabel: "Best €/RC",
      sortWorstLabel: "Worst €/RC",
      sortMostLabel: "Most RC",
      sortFewestLabel: "Fewest RC",
    }
  }

  return {
    quantityLabel: "Units",
    quantityPlural: "units",
    perUnitLabel: "Per unit",
    sortBestLabel: "Best €/unit",
    sortWorstLabel: "Worst €/unit",
    sortMostLabel: "Most units",
    sortFewestLabel: "Fewest units",
  }
}

export function resolveGameName(gameId: string, gameName?: string | null) {
  if (gameName) return gameName
  if (isMobileLegendsGame(gameId)) return DEFAULT_GAME_NAME
  if (isPgrGame(gameId)) return PGR_GAME_NAME
  return `Game ${gameId}`
}
