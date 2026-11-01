import { useEffect, useRef, useState } from "react"
import { ArrowUp, History, Mic, MicOff } from "lucide-react"
import { ChatMessageContent } from "@/components/chat/ChatMessageContent"
import { OptionDialog } from "@/components/OptionDialog"
import { ScreenTopBar } from "@/components/ScreenTopBar"
import { Spinner } from "@/components/Spinner"
import { Button } from "@/components/ui/button"
import { useChat, useRegisterPageContext } from "@/context/ChatContext"
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition"
import { cn } from "@/lib/utils"

const SUGGESTIONS = [
  "Who is cheapest right now?",
  "Is 600 RC cheaper than 119 + 71 + 28?",
  "What changed since the last scrape?",
]

export function AskPage() {
  const {
    messages,
    isLoading,
    sendMessage,
    executeAction,
    sessions,
    sessionId,
    loadSession,
    startNewChat,
    removeSession,
  } = useChat()
  const [input, setInput] = useState("")
  const [historyOpen, setHistoryOpen] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useRegisterPageContext({ page: "chat" })

  const { listening, supported, toggle: toggleVoice } = useSpeechRecognition(
    (transcript) => {
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      inputRef.current?.focus()
    },
  )

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages, isLoading])

  const submit = async () => {
    const text = input.trim()
    if (!text || isLoading) return
    setInput("")
    await sendMessage(text)
    inputRef.current?.focus()
  }

  return (
    <div className="flex h-svh flex-col pt-2">
      <ScreenTopBar
        back="/"
        title="Ask"
        trailing={
          <>
            <Button variant="quiet" size="sm" onClick={() => void startNewChat()}>
              New chat
            </Button>
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label="Past chats"
              onClick={() => setHistoryOpen(true)}
            >
              <History strokeWidth={1.75} />
            </Button>
          </>
        }
      />

      <div ref={scrollRef} className="-mx-4 flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 && !isLoading ? (
          <div className="flex h-full flex-col justify-end gap-2 pb-2">
            <p className="pb-2 text-sm text-muted-foreground">
              Ask about prices, sellers or what changed.
            </p>
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void sendMessage(suggestion)}
                className="w-fit rounded-full bg-surface px-4 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-surface-high"
              >
                {suggestion}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
              >
                {message.role === "user" ? (
                  <div className="max-w-[85%] rounded-3xl rounded-br-md bg-surface-high px-4 py-2.5 text-base leading-6">
                    {message.content}
                  </div>
                ) : (
                  <div className="max-w-[92%] space-y-3 text-base">
                    <ChatMessageContent content={message.content} />
                    {message.actions && message.actions.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {message.actions.map((action, index) => (
                          <Button
                            key={`${message.id}-${index}`}
                            variant="tonal"
                            size="sm"
                            onClick={() => executeAction(action)}
                          >
                            {action.label}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <Spinner className="size-4" />
                Thinking…
              </div>
            )}
          </div>
        )}
      </div>

      <div className="pb-4">
        <div className="flex items-end gap-1 rounded-3xl bg-surface p-1.5 pl-2">
          {supported && (
            <Button
              variant={listening ? "primary" : "quiet"}
              size="icon-sm"
              aria-label={listening ? "Stop listening" : "Speak"}
              onClick={toggleVoice}
            >
              {listening ? <MicOff strokeWidth={1.75} /> : <Mic strokeWidth={1.75} />}
            </Button>
          )}
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault()
                void submit()
              }
            }}
            placeholder={listening ? "Listening…" : "Ask anything"}
            rows={1}
            className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base leading-6 outline-none placeholder:text-quiet"
          />
          <Button
            size="icon-sm"
            aria-label="Send"
            onClick={() => void submit()}
            disabled={!input.trim() || isLoading}
          >
            <ArrowUp strokeWidth={2} />
          </Button>
        </div>
      </div>

      <OptionDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title="Past chats"
        options={sessions.map((session) => ({ id: session.id, label: session.title }))}
        value={sessionId}
        onSelect={(id) => void loadSession(id)}
        onDelete={removeSession}
        empty="No saved chats yet."
      />
    </div>
  )
}
