import { MessageCircle, X } from "lucide-react"
import { useChat } from "@/context/ChatContext"
import { ChatInterface } from "@/components/chat/ChatInterface"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function ChatWidget() {
  const { widgetOpen, setWidgetOpen } = useChat()

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-3 sm:right-6 sm:bottom-6">
      <div
        className={cn(
          "origin-bottom-right transition-all duration-300 ease-out",
          widgetOpen
            ? "pointer-events-auto scale-100 opacity-100"
            : "pointer-events-none scale-95 opacity-0",
        )}
      >
        <div className="flex h-[min(560px,calc(100svh-6rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border/70 bg-background/95 shadow-2xl shadow-black/30 backdrop-blur-xl">
          <ChatInterface
            mode="widget"
            onMinimize={() => setWidgetOpen(false)}
          />
        </div>
      </div>

      <Button
        size="icon-lg"
        className={cn(
          "size-14 rounded-full shadow-lg shadow-primary/25 transition-transform hover:scale-105",
          widgetOpen && "rotate-0",
        )}
        onClick={() => setWidgetOpen(!widgetOpen)}
        title={widgetOpen ? "Close assistant" : "Open assistant"}
      >
        {widgetOpen ? <X className="size-6" /> : <MessageCircle className="size-6" />}
      </Button>
    </div>
  )
}
