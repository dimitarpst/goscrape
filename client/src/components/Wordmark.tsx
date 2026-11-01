import { cn } from "@/lib/utils"

/**
 * The "o" of "go" is a disc with a gem cut out, the way gocast's "o" holds a
 * cast symbol and gobrick's a target. The disc matches the Go Typeface "o"
 * exactly: a 552-unit circle on a 576-unit advance, sitting on the baseline.
 */
function GemO({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 576 552"
      aria-hidden
      className={cn("inline-block h-[0.552em] w-[0.576em] align-baseline", className)}
      fill="currentColor"
    >
      <path
        fillRule="evenodd"
        d="M288 0a276 276 0 1 0 .01 0Z M210 138h156l91 93-169 183-169-183 91-93Z"
      />
    </svg>
  )
}

/** The brand is always lowercase and set in the Go Typeface: a coloured "go", then "scrape". */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline font-brand text-[2rem] leading-none lowercase",
        className,
      )}
    >
      <span className="text-primary">g</span>
      <GemO className="text-primary" />
      <span className="text-foreground">scrape</span>
    </span>
  )
}
