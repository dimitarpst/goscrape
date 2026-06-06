import { useEffect, useRef, useState } from "react"
import {
  ArrowRight,
  Bot,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react"
import { Link } from "react-router-dom"
import { BrandName } from "@/components/BrandName"
import { useChat } from "@/context/ChatContext"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const SUGGESTIONS = [
  "What's the cheapest diamond deal right now?",
  "Compare the last two Elitedias snapshots",
  "Show me InblackmTH PGR deals",
  "How many snapshots do we have?",
]

interface ChatInterfaceProps {
  mode: "widget" | "page"
  onMinimize?: () => void
}

export function ChatInterface({ mode, onMinimize }: ChatInterfaceProps) {
  const { messages, isLoading, sendMessage, clearMessages, executeAction } =
    useChat()
  const [input, setInput] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isLoading])

  const handleSubmit = async () => {
    const text = input
    setInput("")
    await sendMessage(text)
    inputRef.current?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      void handleSubmit()
    }
  }

  const isPage = mode === "page"

  return (
    <div
      className={cn(
        "flex flex-col",
        isPage ? "min-h-[calc(100svh-12rem)]" : "h-full",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between border-b border-border/60 px-4 py-3",
          isPage ? "rounded-t-2xl bg-card/60" : "bg-card/80",
        )}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Sparkles className="size-4" />
          </div>
          <div>
            <p className="font-display text-sm font-semibold">
              <BrandName suffix=" assistant" />
            </p>
            <p className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
              Full data access
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={clearMessages}
            title="Clear chat"
          >
            <Trash2 />
          </Button>
          {isPage ? (
            <Button
              variant="ghost"
              size="icon-sm"
              render={<Link to="/" />}
              title="Back to app"
            >
              <Minimize2 />
            </Button>
          ) : (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                render={<Link to="/chat" />}
                title="Open full page chat"
              >
                <Maximize2 />
              </Button>
              {onMinimize && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onMinimize}
                  title="Minimize"
                >
                  <Minimize2 />
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      <div
        ref={scrollRef}
        className={cn(
          "flex-1 space-y-4 overflow-y-auto px-4 py-4",
          isPage ? "min-h-0" : "max-h-[min(420px,50svh)]",
        )}
      >
        {messages.map((message) => (
          <div
            key={message.id}
            className={cn(
              "flex gap-2.5",
              message.role === "user" ? "flex-row-reverse" : "flex-row",
            )}
          >
            <div
              className={cn(
                "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                message.role === "user"
                  ? "bg-primary/20 text-primary"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {message.role === "user" ? (
                <span className="text-xs font-bold">You</span>
              ) : (
                <Bot className="size-4" />
              )}
            </div>

            <div
              className={cn(
                "max-w-[85%] space-y-2",
                message.role === "user" ? "text-right" : "text-left",
              )}
            >
              <div
                className={cn(
                  "rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
                  message.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : "border border-border/60 bg-muted/40",
                )}
              >
                {message.content}
              </div>

              {message.actions && message.actions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {message.actions.map((action, index) => (
                    <Button
                      key={`${message.id}-action-${index}`}
                      variant="outline"
                      size="sm"
                      onClick={() => executeAction(action)}
                    >
                      <ExternalLink data-icon="inline-start" />
                      {action.label}
                      <ArrowRight data-icon="inline-end" />
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Thinking…
          </div>
        )}
      </div>

      {messages.length <= 1 && !isLoading && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void sendMessage(suggestion)}
              className="rounded-full border border-border/60 bg-muted/30 px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      <div className="border-t border-border/60 p-3">
        <div className="flex items-end gap-2 rounded-2xl border border-border/60 bg-muted/20 p-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about deals, snapshots, comparisons…"
            rows={1}
            className="max-h-28 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button
            size="icon-sm"
            onClick={() => void handleSubmit()}
            disabled={!input.trim() || isLoading}
          >
            <Send />
          </Button>
        </div>
      </div>
    </div>
  )
}
