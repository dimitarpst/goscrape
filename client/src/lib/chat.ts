export interface ChatAction {
  type: "navigate"
  path: string
  label: string
}

export interface PageContext {
  pathname: string
  search: string
  sellerId?: string
  gameId?: string
}

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  content: string
  actions?: ChatAction[]
}

interface ChatApiMessage {
  role: "user" | "assistant"
  content: string
}

export async function sendChatMessage(
  messages: ChatApiMessage[],
  pageContext: PageContext,
): Promise<{ message: string; actions: ChatAction[] }> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, pageContext }),
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error ?? "Chat request failed")
  }

  return data
}
