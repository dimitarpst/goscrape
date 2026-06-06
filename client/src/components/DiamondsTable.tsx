import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import type { DiamondItem } from "@/types"

interface DiamondsTableProps {
  data: DiamondItem[]
}

export function DiamondsTable({ data }: DiamondsTableProps) {
  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
        <p className="text-lg font-medium text-foreground">No data yet</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Hit Start Scraping to pull live Kaleoz listings and calculate true
          checkout costs.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Item</TableHead>
            <TableHead className="text-right">Listed</TableHead>
            <TableHead className="text-right">Fee</TableHead>
            <TableHead className="text-right">True Cost</TableHead>
            <TableHead className="text-right">Diamonds</TableHead>
            <TableHead className="text-right">€/Diamond</TableHead>
            <TableHead className="text-right">Page</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((item, index) => (
            <TableRow key={`${item.itemName}-${index}`}>
              <TableCell className="max-w-xs font-medium">
                {item.itemName}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">
                €{item.listedPrice ?? item.price}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">
                €{item.serviceFee ?? "—"}
              </TableCell>
              <TableCell className="text-right font-semibold text-primary">
                €{item.price}
              </TableCell>
              <TableCell className="text-right">{item.diamonds}</TableCell>
              <TableCell className="text-right font-mono text-sm">
                {item.pricePerDiamond}
              </TableCell>
              <TableCell className="text-right">
                <Badge variant="secondary">{item.page}</Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
