import { cn } from "@/lib/utils"

export interface PillOption {
  id: string
  label: string
  disabled?: boolean
}

/** A row of choices. The chosen one is inverted (ink on paper), the rest are outlined, like gobrick's groups. */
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
              "h-10 rounded-full border px-4 text-sm font-medium transition-colors duration-200 disabled:opacity-40",
              selected
                ? "border-inverse bg-inverse text-inverse-foreground"
                : "border-line bg-transparent text-foreground hover:bg-foreground/8",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
