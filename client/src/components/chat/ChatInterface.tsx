import { useEffect, useRef, useState } from "react"
import {
  ArrowRight,
  Bot,
  ExternalLink,
  History,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Minimize2,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react"
import { Link } from "react-router-dom"
import { BrandName } from "@/components/BrandName"
import { ChatMessageContent } from "@/components/chat/ChatMessageContent"
import { useChat } from "@/context/ChatContext"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const SUGGESTIONS = [
  "Is 600 RC cheaper than buying 119+71+28 separately?",
  "Who wins on PGR for my selected sellers?",
  "Compare the last two Elitedias snapshots",
  "What's the cheapest deal right now?",
]

interface ChatInterfaceProps {
  mode: "widget" | "page"
  onMinimize?: () => void
}

export function ChatInterface({ mode, onMinimize }: ChatInterfaceProps) {
  const {
    messages,
    isLoading,
    sendMessage,
    clearMessages,
    executeAction,
    sessions,
    sessionsLoading,
    sessionId,
    loadSession,
    startNewChat,
    removeSession,
  } = useChat()
  const [input, setInput] = useState("")
  const [historyOpen, setHistoryOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const { listening, supported, toggle: toggleVoice } = useSpeechRecognition(
    (transcript) => {
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      inputRef.current?.focus()
    },
  )

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isLoading])

  const handleSubmit = async () => {
    const text = input.trim()
    if (!text || isLoading) return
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
        "relative flex flex-col",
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
            variant={historyOpen ? "secondary" : "ghost"}
            size="icon-sm"
            onClick={() => setHistoryOpen((open) => !open)}
            title="Chat history"
          >
            <History />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => void startNewChat()}
            title="New chat"
          >
            <MessageSquarePlus />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => void clearMessages()}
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

      {historyOpen && (
        <div className="max-h-44 overflow-y-auto border-b border-border/60 bg-muted/15 px-3 py-2">
          {sessionsLoading ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              Loading chats…
            </p>
          ) : sessions.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">
              No saved chats yet.
            </p>
          ) : (
            <div className="space-y-1">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-2 py-1.5",
                    session.id === sessionId && "bg-primary/10",
                  )}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left text-sm hover:text-foreground"
                    onClick={() => {
                      void loadSession(session.id)
                      setHistoryOpen(false)
                    }}
                  >
                    {session.title}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void removeSession(session.id)}
                    title="Delete chat"
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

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
                  "rounded-2xl px-3.5 py-2.5 text-sm",
                  message.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : "border border-border/60 bg-muted/40",
                )}
              >
                <ChatMessageContent
                  content={message.content}
                  variant={message.role === "user" ? "user" : "assistant"}
                />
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
          {supported && (
            <Button
              type="button"
              variant={listening ? "default" : "ghost"}
              size="icon-sm"
              onClick={toggleVoice}
              title={listening ? "Stop voice input" : "Voice input"}
              className={cn(listening && "animate-pulse")}
            >
              {listening ? <MicOff /> : <Mic />}
            </Button>
          )}
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              listening
                ? "Listening…"
                : "Ask about deals, snapshots, comparisons…"
            }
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
