import { cn } from "@/lib/utils"

export interface PillOption {
  id: string
  label: string
  disabled?: boolean
}

/** A row of choices. The chosen one is inverted: ink on paper, no accent. */
export function Pills({
  options,
  value,
  onChange,
  className,
}: {
  options: PillOption[]
  value: string | null
  onChange: (id: string) => void
  className?: string
}) {
  return (
    <div className={cn("flex flex-wrap gap-2", className)} role="group">
      {options.map((option) => {
        const selected = option.id === value
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            disabled={option.disabled}
            onClick={() => onChange(option.id)}
            className={cn(
              "h-10 rounded-full px-4 text-sm font-medium transition-colors duration-200 disabled:opacity-40",
              selected
                ? "bg-foreground text-background"
                : "bg-surface text-foreground hover:bg-surface-high",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
