import { useState } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface AddSellerFormProps {
  onAdd: (input: string) => Promise<void>
}

export function AddSellerForm({ onAdd }: AddSellerFormProps) {
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!input.trim()) return

    setLoading(true)
    try {
      await onAdd(input)
      setInput("")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
      <Input
        value={input}
        onChange={(event) => setInput(event.target.value)}
        placeholder="Paste Kaleoz store URL or seller ID (e.g. 2382356)"
        className="flex-1"
      />
      <Button type="submit" disabled={loading || !input.trim()} className="gap-2">
        <Plus className="size-4" />
        {loading ? "Adding..." : "Add Seller"}
      </Button>
    </form>
  )
}
