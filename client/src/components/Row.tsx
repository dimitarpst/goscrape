import type { ReactNode } from "react"
import { ArrowUpRight, ChevronRight } from "lucide-react"
import { Link } from "react-router-dom"
import { cn } from "@/lib/utils"

interface RowProps {
  /** Main text on the left. */
  label: ReactNode
  /** Smaller muted text under the label. Hidden on wide screens when `middle` is given. */
  detail?: ReactNode
  /** A middle column, shown only on wide screens. */
  middle?: ReactNode
  /** Text on the right, aligned to the label. */
  value?: ReactNode
  /** Smaller muted text under the value. */
  valueDetail?: ReactNode
  leading?: ReactNode
  /** What sits at the far right. Defaults to a chevron for links and buttons. */
  trailing?: "chevron" | "external" | "none" | ReactNode
  to?: string
  href?: string
  onClick?: () => void
  disabled?: boolean
  className?: string
}

// concentric with Group: 28 − 12 (its p-5 less the body's -mx-2)
const base =
  "flex w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-left transition-colors duration-150 lg:gap-4"

/** One line inside a Group: label and detail on the left, value on the right, then a chevron. */
export function Row({
  label,
  detail,
  middle,
  value,
  valueDetail,
  leading,
  trailing,
  to,
  href,
  onClick,
  disabled,
  className,
}: RowProps) {
  const interactive = Boolean(to || href || onClick) && !disabled
  const mark =
    trailing === undefined ? (href ? "external" : interactive ? "chevron" : "none") : trailing

  const content = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-6">{label}</span>
        {detail !== undefined && detail !== null && (
          <span
            className={cn(
              "block truncate text-sm leading-5 text-muted-foreground",
              middle !== undefined && "lg:hidden",
            )}
          >
            {detail}
          </span>
        )}
      </span>
      {middle !== undefined && (
        <span className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">{middle}</span>
      )}
      {(value !== undefined || valueDetail !== undefined) && (
        <span className="shrink-0 text-right">
          {value !== undefined && (
            <span className="tabular block text-base leading-6 font-medium">{value}</span>
          )}
          {valueDetail !== undefined && (
            <span className="tabular block text-sm leading-5 text-muted-foreground">
              {valueDetail}
            </span>
          )}
        </span>
      )}
      {mark === "chevron" && (
        <ChevronRight className="size-5 shrink-0 text-quiet" strokeWidth={1.75} />
      )}
      {mark === "external" && (
        <ArrowUpRight className="size-5 shrink-0 text-quiet" strokeWidth={1.75} />
      )}
      {mark !== "chevron" && mark !== "external" && mark !== "none" && mark}
    </>
  )

  const classes = cn(
    base,
    interactive && "hover:bg-foreground/8",
    disabled && "opacity-40",
    className,
  )

  if (to && !disabled) {
    return (
      <Link to={to} className={classes}>
        {content}
      </Link>
    )
  }
  if (href && !disabled) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={classes}>
        {content}
      </a>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={classes}>
        {content}
      </button>
    )
  }
  return <div className={classes}>{content}</div>
}
