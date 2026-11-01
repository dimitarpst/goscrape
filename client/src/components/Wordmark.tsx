import { cn } from "@/lib/utils"

/** A cut gem stands in for the "o", the way gocast's "o" is a cast symbol. */
function Gem({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      fill="currentColor"
      fillRule="evenodd"
    >
      <path d="M6.6 3h10.8L23 9.4 12 22 1 9.4 6.6 3Zm1 2L4.4 8.6h4.1L10 5H7.6Zm4.9 0-1.5 3.6h3.1L12.5 5Zm2.9 0L17 8.6h3.1L16.4 5h-1Zm4.3 5.6H17l-2.8 7.9 5.5-7.9Zm-6.6 0H9.4l2.6 7.4 2.6-7.4Zm-6.1 0H4.6l5.5 7.9L7 10.6Z" />
    </svg>
  )
}

/** The brand is always lowercase: a gold "go" with the gem, then a plain "scrape". */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-baseline font-brand text-[2rem] leading-none font-semibold tracking-[-0.02em] lowercase",
        className,
      )}
    >
      <span className="text-primary">g</span>
      <Gem className="mx-[0.01em] size-[0.86em] translate-y-[0.1em] self-center text-primary" />
      <span className="text-foreground">scrape</span>
    </span>
  )
}
