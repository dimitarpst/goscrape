import { cn } from "@/lib/utils"

/** The brand is always lowercase: a mint "go" and a plain "scrape". */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "text-[1.75rem] leading-none font-bold tracking-[-0.03em] lowercase",
        className,
      )}
    >
      <span className="text-primary">go</span>
      <span className="text-foreground">scrape</span>
    </span>
  )
}
