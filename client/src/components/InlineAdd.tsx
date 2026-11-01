import { useEffect, useRef, useState } from "react"
import { Plus, X } from "lucide-react"
import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

interface InlineAddProps {
  label: string
  placeholder: string
  /** Return false to mark the text invalid without submitting. */
  validate?: (value: string) => boolean
  onSubmit: (value: string) => Promise<void>
}

/** gobrick's "+ Add …" chip: an outlined pill that turns into a text field in place. Enter saves, Esc closes. */
export function InlineAdd({ label, placeholder, validate, onSubmit }: InlineAddProps) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState("")
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const close = () => {
    setEditing(false)
    setValue("")
    setInvalid(false)
    setError(null)
  }

  const submit = async () => {
    const trimmed = value.trim()
    if (!trimmed) return close()
    if (validate && !validate(trimmed)) {
      setInvalid(true)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit(trimmed)
      close()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line pr-4 pl-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-high/60 hover:text-foreground"
      >
        <Plus className="size-4" strokeWidth={2} />
        {label}
      </button>
    )
  }

  return (
    <span className="inline-flex flex-col gap-1.5">
      <span
        className={cn(
          "inline-flex h-10 w-72 max-w-full items-center gap-1 rounded-full border pr-1 pl-4 transition-colors",
          invalid ? "border-error" : "border-line",
        )}
      >
        <input
          ref={inputRef}
          value={value}
          disabled={busy}
          placeholder={placeholder}
          onChange={(event) => {
            setValue(event.target.value)
            setInvalid(false)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              void submit()
            } else if (event.key === "Escape") {
              close()
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-quiet"
        />
        {busy ? (
          <Spinner className="mr-2 size-4" />
        ) : (
          <button
            type="button"
            aria-label="Cancel"
            onClick={close}
            className="grid size-8 place-items-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" strokeWidth={2} />
          </button>
        )}
      </span>
      {error && <span className="px-4 text-sm text-error">{error}</span>}
    </span>
  )
}
