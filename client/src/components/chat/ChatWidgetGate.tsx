import { useLocation } from "react-router-dom"
import { ChatWidget } from "@/components/chat/ChatWidget"

export function ChatWidgetGate() {
  const location = useLocation()

  if (location.pathname === "/chat") {
    return null
  }

  return <ChatWidget />
}
