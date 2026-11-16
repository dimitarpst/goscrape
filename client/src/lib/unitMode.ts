import { useSyncExternalStore } from "react"
import { formatPpd, formatUnitsPerEuro } from "@/lib/format"
import { getGameCurrencyLabels } from "@/lib/gameConfig"
import type { SortDir } from "@/lib/sort"

/**
 * How value is shown: € per diamond (the default, lower is better) or turned
 * around as diamonds per € (higher is better). One switch flips every screen at
 * once and the browser remembers it. Sorting never changes meaning: "best
 * first" stays best first, only the arrow follows the numbers on screen.
 */
export type UnitMode = "eurPerUnit" | "unitsPerEur"

const KEY = "goscrape.unitMode"
const listeners = new Set<() => void>()

function read(): UnitMode {
  try {
    return localStorage.getItem(KEY) === "unitsPerEur" ? "unitsPerEur" : "eurPerUnit"
  } catch {
    return "eurPerUnit"
  }
}

let mode: UnitMode = read()

export function toggleUnitMode() {
  mode = mode === "eurPerUnit" ? "unitsPerEur" : "eurPerUnit"
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useUnitMode() {
  return useSyncExternalStore(subscribe, () => mode, () => "eurPerUnit" as UnitMode)
}

export interface ValueFormat {
  mode: UnitMode
  /** True when showing diamonds per €, where a bigger number is better. */
  flipped: boolean
  /** A stored € per diamond value, written the way the current mode shows it. */
  format: (pricePerUnit: string) => string
  /** Small print after a number in a table: "per diamond" or "per €". */
  unit: string
  /** The longer form for sentences: "per diamond" or "diamonds per €". */
  unitLong: string
  /** Column heading: "Per diamond" or "Diamonds per €". */
  header: string
  /** Short name of the mode the switch leads to, for its label. */
  other: string
  /** Value sorts store € per diamond ascending; this is the arrow to draw for them. */
  shownDir: (dir: SortDir) => SortDir
}

export function useValueFormat(gameId: string): ValueFormat {
  const current = useUnitMode()
  const currency = getGameCurrencyLabels(gameId)
  const singular = currency.perUnitLabel.replace(/^Per /, "")
  const flipped = current === "unitsPerEur"
  const eurPer = `€/${singular}`
  const perEur = `${currency.quantityPlural}/€`

  return {
    mode: current,
    flipped,
    format: flipped ? formatUnitsPerEuro : formatPpd,
    unit: flipped ? "per €" : currency.perUnitLabel.toLowerCase(),
    unitLong: flipped ? `${currency.quantityPlural} per €` : currency.perUnitLabel.toLowerCase(),
    header: flipped ? `${currency.quantityLabel} per €` : currency.perUnitLabel,
    other: flipped ? eurPer : perEur,
    shownDir: (dir) => (flipped ? (dir === "asc" ? "desc" : "asc") : dir),
  }
}
