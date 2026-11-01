import { type ReactNode } from "react"
import { cn } from "@/lib/utils"

interface ChatMessageContentProps {
  content: string
}

function parseInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let cursor = 0
  let key = 0

  while (cursor < text.length) {
    const open = text.indexOf("**", cursor)
    if (open === -1) {
      if (cursor < text.length) nodes.push(text.slice(cursor))
      break
    }

    if (open > cursor) {
      nodes.push(text.slice(cursor, open))
    }

    const close = text.indexOf("**", open + 2)
    if (close === -1) {
      nodes.push(text.slice(open))
      break
    }

    nodes.push(
      <strong key={key++} className="font-medium">
        {text.slice(open + 2, close)}
      </strong>,
    )

    cursor = close + 2
  }

  return nodes
}

export function ChatMessageContent({ content }: ChatMessageContentProps) {
  const lines = content.split("\n")

  return (
    <div className="space-y-1">
      {lines.map((line, index) => {
        if (line.trim() === "") {
          return <div key={index} className="h-2" aria-hidden />
        }

        const isBullet = line.trimStart().startsWith("- ")
        const isSubLine = line.startsWith("  ")
        const display = isBullet ? line.trimStart().slice(2) : line

        return (
          <p
            key={index}
            className={cn(
              "leading-6",
              isBullet && "flex gap-2",
              isSubLine && "pl-4 text-muted-foreground",
            )}
          >
            {isBullet && <span className="shrink-0 text-muted-foreground">·</span>}
            <span>{parseInlineMarkdown(display)}</span>
          </p>
        )
      })}
    </div>
  )
}
