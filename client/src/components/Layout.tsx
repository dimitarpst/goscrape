import { Gem } from "lucide-react"
import { Link } from "react-router-dom"
import { Badge } from "@/components/ui/badge"

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-svh bg-background">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_oklch(0.62_0.22_25_/_0.12),_transparent_55%)]" />

      <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2 transition-opacity hover:opacity-80"
        >
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Gem className="size-4" />
          </div>
          <Badge variant="secondary">Kaleoz Seller Hub</Badge>
        </Link>

        {children}
      </div>
    </div>
  )
}
