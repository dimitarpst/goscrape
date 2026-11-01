import type { ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { Link } from "react-router-dom"

/** Back arrow and title, shared by every screen under Home. */
export function ScreenTopBar({
  title,
  back,
  trailing,
}: {
  title: ReactNode
  back: string
  trailing?: ReactNode
}) {
  return (
    <div className="-ml-3 flex h-14 items-center gap-1">
      <Link
        to={back}
        aria-label="Back"
        className="grid size-12 shrink-0 place-items-center rounded-full text-foreground transition-colors hover:bg-surface"
      >
        <ArrowLeft className="size-6" strokeWidth={1.75} />
      </Link>
      <h1 className="min-w-0 flex-1 truncate text-2xl leading-8">{title}</h1>
      {trailing}
    </div>
  )
}
