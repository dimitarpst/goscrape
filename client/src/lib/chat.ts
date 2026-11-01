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

export interface ChatReply {
  message: string
  actions: ChatAction[]
  sessionId: string | null
}

/** One line of the streamed answer. */
type AskLine =
  | { type: "ping" }
  | { type: "status"; text: string }
  | ({ type: "done" } & ChatReply)
  | { type: "error"; status: number; error: string }

const UNREACHABLE =
  "Couldn't reach goscrape. Check your connection, and if an ad blocker is on, allow this site."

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

/** Reads a response of JSON lines, handing each one over as soon as it arrives. */
async function readLines(response: Response, onLine: (line: AskLine) => void) {
  const handle = (raw: string) => {
    const text = raw.trim()
    if (!text) return
    try {
      onLine(JSON.parse(text) as AskLine)
    } catch {
      // A torn line; the next one will be whole.
    }
  }

  if (!response.body) {
    for (const line of (await response.text()).split("\n")) handle(line)
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  for (;;) {
    const { done, value } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) handle(line)
    if (done) break
  }
  handle(buffer)
}

/**
 * Sends the conversation and waits for the answer. The server streams what it
 * is doing in the meantime ("Reading Elitedias prices…"), which goes to
 * `onStatus`, so a long answer never looks stuck.
 */
export async function sendChatMessage(
  messages: ChatApiMessage[],
  pageContext: PageContext,
  sessionId?: string | null,
  onStatus?: (text: string) => void,
): Promise<ChatReply> {
  let response: Response
  try {
    response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ messages, pageContext, sessionId }),
    })
  } catch {
    throw new Error(UNREACHABLE)
  }

  if (!response.ok) await parseError(response)

  let reply: ChatReply | null = null
  let failure: string | null = null
  try {
    await readLines(response, (line) => {
      if (line.type === "status") onStatus?.(line.text)
      else if (line.type === "done") {
        reply = { message: line.message, actions: line.actions ?? [], sessionId: line.sessionId }
      } else if (line.type === "error") failure = line.error
    })
  } catch {
    throw new Error("The connection dropped before the answer arrived. Try again.")
  }

  if (failure) throw new Error(failure)
  if (!reply) throw new Error("The answer never arrived. Try again.")
  return reply
}
