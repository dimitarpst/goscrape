import { Scale, Sparkles } from "lucide-react"
import { Link } from "react-router-dom"
import { BrandName } from "@/components/BrandName"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/context/AccessContext"

export function Layout({ children }: { children: React.ReactNode }) {
  const { canManage } = useAccess()
  return (
    <div className="aurora-stack-fill min-h-svh overflow-x-hidden">
      <div className="relative mx-auto min-w-0 max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-start justify-between gap-4">
          <Link
            to="/"
            className="inline-flex flex-col gap-0.5 transition-opacity hover:opacity-80"
          >
            <BrandName className="font-display text-2xl font-bold tracking-tight" />
            <p className="font-mono text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
              Kaleoz intelligence
            </p>
          </Link>

          <div className="flex shrink-0 flex-wrap gap-2">
            {!canManage && <Button variant="ghost" size="sm" render={<a href="/admin" />}>
              Admin sign-in
            </Button>}
            <Button
              variant="outline"
              size="sm"
              render={<Link to="/market" />}
            >
              <Scale data-icon="inline-start" />
              Compare sellers
            </Button>
            {canManage && <Button variant="outline" size="sm" render={<Link to="/chat" />}>
              <Sparkles data-icon="inline-start" />
              AI Assistant
            </Button>}
          </div>
        </div>

        {children}
      </div>
    </div>
  )
}
