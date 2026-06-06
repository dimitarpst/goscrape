import { useEffect, useState } from "react"
import { GitCompareArrows } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { fetchSnapshots, loadSnapshot } from "@/lib/api"
import { buildComparison, getChangeClass } from "@/lib/comparison"
import type { DiamondItem } from "@/types"

interface SnapshotOption {
  value: string
  label: string
}

interface ComparisonDialogProps {
  sellerId: string
  currentData: DiamondItem[]
  includeCurrent: boolean
  refreshKey?: number
}

export function ComparisonDialog({
  sellerId,
  currentData,
  includeCurrent,
  refreshKey = 0,
}: ComparisonDialogProps) {
  const [open, setOpen] = useState(false)
  const [snapshots, setSnapshots] = useState<SnapshotOption[]>([])
  const [snapshot1Key, setSnapshot1Key] = useState("")
  const [snapshot2Key, setSnapshot2Key] = useState("")
  const [rows, setRows] = useState<ReturnType<typeof buildComparison>>([])
  const [comparing, setComparing] = useState(false)

  useEffect(() => {
    if (!open) return

    fetchSnapshots(sellerId)
      .then((stored) => {
        const options: SnapshotOption[] = stored.map((snapshot) => ({
          value: String(snapshot.id),
          label: snapshot.label,
        }))

        if (includeCurrent) {
          options.unshift({ value: "current", label: "Current Data" })
        }

        setSnapshots(options)
        setSnapshot1Key(options[1]?.value ?? options[0]?.value ?? "")
        setSnapshot2Key(options[0]?.value ?? "")
        setRows([])
      })
      .catch(console.error)
  }, [open, sellerId, includeCurrent, refreshKey])

  const resolveSnapshot = async (key: string) => {
    if (key === "current") return currentData
    return loadSnapshot(Number(key))
  }

  const compare = async () => {
    if (!snapshot1Key || !snapshot2Key) return

    setComparing(true)
    try {
      const [snapshot1, snapshot2] = await Promise.all([
        resolveSnapshot(snapshot1Key),
        resolveSnapshot(snapshot2Key),
      ])
      setRows(buildComparison(snapshot1, snapshot2))
    } finally {
      setComparing(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" className="gap-2">
            <GitCompareArrows className="size-4" />
            Compare Snapshots
          </Button>
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>Snapshot Comparison</DialogTitle>
          <DialogDescription>
            Compare saved snapshots from the database to track price changes
            over time.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="snapshot1">Snapshot 1</Label>
            <Select
              value={snapshot1Key}
              onValueChange={(value) => setSnapshot1Key(value ?? "")}
            >
              <SelectTrigger id="snapshot1" className="w-full">
                <SelectValue placeholder="Select snapshot" />
              </SelectTrigger>
              <SelectContent>
                {snapshots.map((snapshot) => (
                  <SelectItem key={snapshot.value} value={snapshot.value}>
                    {snapshot.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="snapshot2">Snapshot 2</Label>
            <Select
              value={snapshot2Key}
              onValueChange={(value) => setSnapshot2Key(value ?? "")}
            >
              <SelectTrigger id="snapshot2" className="w-full">
                <SelectValue placeholder="Select snapshot" />
              </SelectTrigger>
              <SelectContent>
                {snapshots.map((snapshot) => (
                  <SelectItem key={snapshot.value} value={snapshot.value}>
                    {snapshot.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Button onClick={() => void compare()} disabled={comparing} className="w-fit">
          {comparing ? "Comparing..." : "Compare"}
        </Button>

        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead rowSpan={2}>Item</TableHead>
                  <TableHead colSpan={2} className="text-center">
                    Price (€)
                  </TableHead>
                  <TableHead rowSpan={2} className="text-right">
                    Δ Price
                  </TableHead>
                  <TableHead colSpan={2} className="text-center">
                    Diamonds
                  </TableHead>
                  <TableHead rowSpan={2} className="text-right">
                    Δ Diamonds
                  </TableHead>
                  <TableHead colSpan={2} className="text-center">
                    €/Diamond
                  </TableHead>
                  <TableHead rowSpan={2} className="text-right">
                    Δ PPD
                  </TableHead>
                </TableRow>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-right">S1</TableHead>
                  <TableHead className="text-right">S2</TableHead>
                  <TableHead className="text-right">S1</TableHead>
                  <TableHead className="text-right">S2</TableHead>
                  <TableHead className="text-right">S1</TableHead>
                  <TableHead className="text-right">S2</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.itemName}>
                    <TableCell className="font-medium">{row.itemName}</TableCell>
                    <TableCell className="text-right">
                      {row.snapshot1Price}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.snapshot2Price}
                    </TableCell>
                    <TableCell
                      className={`text-right ${getChangeClass(row.priceChange)}`}
                    >
                      {row.priceChange}%
                    </TableCell>
                    <TableCell className="text-right">
                      {row.snapshot1Diamonds}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.snapshot2Diamonds}
                    </TableCell>
                    <TableCell
                      className={`text-right ${getChangeClass(row.diamondsChange)}`}
                    >
                      {row.diamondsChange}%
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {row.snapshot1PPD}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {row.snapshot2PPD}
                    </TableCell>
                    <TableCell
                      className={`text-right ${getChangeClass(row.ppdChange)}`}
                    >
                      {row.ppdChange}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
