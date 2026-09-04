import { ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface OpenListingButtonProps {
  url?: string | null
  size?: "xs" | "sm" | "default"
  variant?: "default" | "outline" | "ghost"
  className?: string
  label?: string
}

export function OpenListingButton({
  url,
  size = "sm",
  variant = "outline",
  className,
  label = "Open on Kaleoz",
}: OpenListingButtonProps) {
  if (!url) return null

  return (
    <Button
      variant={variant}
      size={size}
      className={cn("gap-1.5", className)}
      render={
        <a href={url} target="_blank" rel="noopener noreferrer" />
      }
    >
      <ExternalLink data-icon="inline-start" />
      {label}
    </Button>
  )
}
