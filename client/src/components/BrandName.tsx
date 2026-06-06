import { cn } from "@/lib/utils"

export function BrandName({
  className,
  suffix = "",
}: {
  className?: string
  suffix?: string
}) {
  return (
    <span className={cn("lowercase", className)}>
      <span className="text-primary">go</span>
      <span className="text-foreground">scrape{suffix}</span>
    </span>
  )
}
