import { Gem } from "lucide-react"
import { Link } from "react-router-dom"

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-svh overflow-x-hidden bg-background">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_oklch(0.62_0.22_25_/_0.14),_transparent_50%)]" />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_bottom_right,_oklch(0.5_0.12_220_/_0.08),_transparent_45%)]" />

      <div className="relative mx-auto min-w-0 max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="mb-8 inline-flex items-center gap-3 transition-opacity hover:opacity-80"
        >
          <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/15 text-primary shadow-[0_0_24px_-8px_oklch(0.62_0.22_25_/_0.6)]">
            <Gem className="size-5" />
          </div>
          <div>
            <p className="font-display text-sm font-bold tracking-tight">
              Kaleoz Hub
            </p>
            <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
              Diamond scraper
            </p>
          </div>
        </Link>

        {children}
      </div>
    </div>
  )
}
