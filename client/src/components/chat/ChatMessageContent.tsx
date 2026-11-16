import { type ReactNode } from "react"
import { cn } from "@/lib/utils"

interface ChatMessageContentProps {
  content: string
}

// [label](https://…), **bold**, or a bare https:// address (trailing punctuation left out).
// Only http(s) links are made clickable, so a reply can never carry a javascript: link.
const INLINE =
  /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:decoration-primary"
    >
      {children}
    </a>
  )
}

function parseInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let cursor = 0
  let key = 0

  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0
    if (start > cursor) nodes.push(text.slice(cursor, start))

    const [whole, label, href, bold, bare] = match
    if (href) {
      nodes.push(
        <ExternalLink key={key++} href={href}>
          {label}
        </ExternalLink>,
      )
    } else if (bold !== undefined) {
      nodes.push(
        <strong key={key++} className="font-medium">
          {parseInlineMarkdown(bold)}
        </strong>,
      )
    } else if (bare) {
      nodes.push(
        <ExternalLink key={key++} href={bare}>
          {bare}
        </ExternalLink>,
      )
    }

    cursor = start + whole.length
  }

  if (cursor < text.length) nodes.push(text.slice(cursor))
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
