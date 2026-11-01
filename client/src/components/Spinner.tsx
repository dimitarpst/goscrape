import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"

export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      aria-hidden
      className={cn("size-5 shrink-0 animate-spin text-muted-foreground", className)}
      strokeWidth={2}
    />
  )
}
