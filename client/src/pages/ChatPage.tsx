import { BrandName } from "@/components/BrandName"
import { ChatInterface } from "@/components/chat/ChatInterface"
import { useAccess } from "@/context/AccessContext"

export function ChatPage() {
  const { canManage } = useAccess()
  if (!canManage) return <p>AI chat is available to administrators. <a className="underline" href="/admin">Sign in</a></p>
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">
          <BrandName suffix=" assistant" />
        </h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          Ask anything about your sellers, snapshots, and price data. The
          assistant can query your saved scrapes and open the right page when
          you want to dig in visually.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card/40 shadow-xl shadow-black/10 backdrop-blur-sm">
        <ChatInterface mode="page" />
      </div>
    </div>
  )
}
