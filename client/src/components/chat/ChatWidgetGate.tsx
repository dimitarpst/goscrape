import { useLocation } from "react-router-dom"
import { ChatWidget } from "@/components/chat/ChatWidget"
import { useAccess } from "@/context/AccessContext"

export function ChatWidgetGate() {
  const location = useLocation()
  const { canManage } = useAccess()

  if (!canManage || location.pathname === "/chat") {
    return null
  }

  return <ChatWidget />
}
