import { ArrowRight, Store } from "lucide-react"
import { Link } from "react-router-dom"
import { Badge } from "@/components/ui/badge"
import type { Seller } from "@/types"

interface SellerDoorProps {
  seller: Seller
  index: number
}

export function SellerDoor({ seller, index }: SellerDoorProps) {
  return (
    <Link
      to={`/seller/${seller.sellerId}`}
      className="group relative flex min-h-56 flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card/80 p-6 transition-all hover:border-primary/50 hover:bg-card hover:shadow-[0_0_40px_-12px_color-mix(in_srgb,#ff7670_45%,transparent)]"
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-primary/60 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />

      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/15 text-primary transition-colors group-hover:bg-primary/25">
            <Store className="size-6" />
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {String(index + 1).padStart(2, "0")}
          </Badge>
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
            {seller.name}
          </h2>
          <p className="mt-1 font-mono text-xs tracking-wider text-muted-foreground uppercase">
            Seller {seller.sellerId}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between pt-6 text-sm font-medium text-primary">
        <span>Enter</span>
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
      </div>
    </Link>
  )
}
