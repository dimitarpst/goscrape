export interface ChatAction {
  type: "navigate"
  path: string
  label: string
}

export interface ChatSessionSummary {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export interface PageContext {
  pathname: string
  search: string
  page?: "home" | "market" | "seller" | "compare" | "chat"
  sellerId?: string
  sellerName?: string
  gameId?: string
  gameName?: string
  selectedSellerIds?: string[]
  selectedSellerNames?: string[]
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

async function parseError(response: Response) {
  const payload = (await response.json().catch(() => null)) as {
    error?: string
  } | null
  throw new Error(payload?.error ?? `Request failed (${response.status})`)
}

export async function fetchChatSessions() {
  const response = await fetch("/api/chat/sessions")
  if (!response.ok) await parseError(response)
  return response.json() as Promise<ChatSessionSummary[]>
}

export async function fetchChatSession(sessionId: string) {
  const response = await fetch(`/api/chat/sessions/${sessionId}`)
  if (!response.ok) await parseError(response)
  return response.json() as Promise<{
    session: ChatSessionSummary
    messages: ChatMessage[]
  }>
}

export async function createChatSession(title?: string) {
  const response = await fetch("/api/chat/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  })
  if (!response.ok) await parseError(response)
  return response.json() as Promise<ChatSessionSummary>
}

export async function deleteChatSession(sessionId: string) {
  const response = await fetch(`/api/chat/sessions/${sessionId}`, {
    method: "DELETE",
  })
  if (!response.ok) await parseError(response)
}

export async function sendChatMessage(
  messages: ChatApiMessage[],
  pageContext: PageContext,
  sessionId?: string | null,
): Promise<{ message: string; actions: ChatAction[]; sessionId: string | null }> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, pageContext, sessionId }),
  })

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error ?? "Chat request failed")
  }

  return data
}
