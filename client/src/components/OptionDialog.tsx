import { useState, type ReactNode } from "react"
import { Check, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface DialogOption {
  id: string
  label: ReactNode
  detail?: ReactNode
}

interface OptionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  options: DialogOption[]
  value?: string | null
  onSelect: (id: string) => void
  /** When given, each option gets a delete control that asks once before removing. */
  onDelete?: (id: string) => void | Promise<void>
  empty?: string
  busy?: boolean
}

/** Picking a value happens in a list, never a dropdown. Tapping a row chooses and closes. */
export function OptionDialog({
  open,
  onOpenChange,
  title,
  options,
  value,
  onSelect,
  onDelete,
  empty = "Nothing here yet.",
  busy,
}: OptionDialogProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const close = () => {
    setConfirmId(null)
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setConfirmId(null)
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <div className="-mx-2 min-h-0 overflow-y-auto">
          {options.length === 0 ? (
            <p className="px-2 py-3 text-base text-muted-foreground">{empty}</p>
          ) : (
            options.map((option) => {
              const selected = option.id === value
              const confirming = confirmId === option.id
              return (
                <div
                  key={option.id}
                  className="flex items-center gap-1"
                  onMouseLeave={() => confirming && setConfirmId(null)}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onSelect(option.id)
                      close()
                    }}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-3 rounded-md py-2.5 pr-2 pl-3 text-left transition-colors hover:bg-surface-high/60 disabled:opacity-40",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base leading-6">{option.label}</span>
                      {option.detail !== undefined && (
                        <span className="block truncate text-sm leading-5 text-muted-foreground">
                          {option.detail}
                        </span>
                      )}
                    </span>
                    {selected && (
                      <Check className="size-5 shrink-0 text-primary" strokeWidth={2} />
                    )}
                  </button>
                  {onDelete &&
                    (confirming ? (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setConfirmId(null)
                          void onDelete(option.id)
                        }}
                      >
                        Delete
                      </Button>
                    ) : (
                      <Button
                        variant="quiet"
                        size="icon-sm"
                        aria-label="Delete"
                        disabled={busy}
                        onClick={() => setConfirmId(option.id)}
                      >
                        <Trash2 strokeWidth={1.75} />
                      </Button>
                    ))}
                </div>
              )
            })
          )}
        </div>
        <div className="flex justify-end">
          <Button variant="text" size="sm" onClick={close}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
