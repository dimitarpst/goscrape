import { Group } from "@/components/Group"
import { cn } from "@/lib/utils"

/** A placeholder block that pulses until the real thing arrives. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded-lg bg-surface-high", className)} />
}

/** The shape of one list row while it loads. */
export function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 lg:gap-4 lg:py-3">
      <Skeleton className="size-10 shrink-0 rounded-xl lg:size-12" />
      <span className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-44 max-w-full" />
      </span>
      <span className="shrink-0 space-y-2">
        <Skeleton className="ml-auto h-4 w-16" />
        <Skeleton className="ml-auto h-3 w-24" />
      </span>
    </div>
  )
}

/** A card of placeholder rows. */
export function ListSkeleton({
  title,
  rows = 6,
  className,
  scroll,
}: {
  title?: string
  rows?: number
  className?: string
  scroll?: boolean
}) {
  return (
    <Group title={title} className={className} scroll={scroll}>
      {Array.from({ length: rows }, (_, index) => (
        <RowSkeleton key={index} />
      ))}
    </Group>
  )
}

/** Placeholder seller tiles. */
export function TilesSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2 px-1 lg:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex flex-col items-center gap-2 px-3 py-4 lg:py-6">
          <Skeleton className="size-14 rounded-full lg:size-16" />
          <Skeleton className="mt-1 h-4 w-24" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  )
}
