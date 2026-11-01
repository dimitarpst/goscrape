import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import {
  createChatSession,
  deleteChatSession,
  fetchChatSession,
  fetchChatSessions,
  sendChatMessage,
  type ChatAction,
  type ChatMessage,
  type ChatSessionSummary,
  type PageContext,
} from "@/lib/chat"
import { isSameAppDestination } from "@/lib/navigation"
import { useAccess } from "@/context/AccessContext"

const ACTIVE_SESSION_KEY = "goscrape_active_session_id"

interface ChatContextValue {
  messages: ChatMessage[]
  isLoading: boolean
  /** What the assistant is doing right now, while a reply is on its way. */
  status: string
  sendMessage: (text: string) => Promise<void>
  executeAction: (action: ChatAction) => void
  pageContext: PageContext
  sessionId: string | null
  sessions: ChatSessionSummary[]
  sessionsLoading: boolean
  loadSession: (sessionId: string) => Promise<void>
  startNewChat: () => Promise<void>
  removeSession: (sessionId: string) => Promise<void>
}

const ChatContext = createContext<ChatContextValue | null>(null)
const PageExtrasContext = createContext<(extras: Partial<PageContext>) => void>(
  () => {},
)

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function inferPage(pathname: string): PageContext["page"] {
  if (pathname === "/" || pathname === "/market") return "market"
  if (pathname === "/ask" || pathname === "/chat") return "chat"
  if (pathname.endsWith("/compare")) return "compare"
  if (pathname.startsWith("/seller/")) return "seller"
  return "home"
}

export function useRegisterPageContext(extras: Partial<PageContext>) {
  const setExtras = useContext(PageExtrasContext)
  // Compared by content, so screens can pass a fresh object each render.
  const key = JSON.stringify(extras)

  useEffect(() => {
    setExtras(JSON.parse(key) as Partial<PageContext>)
    return () => setExtras({})
  }, [key, setExtras])
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { canManage } = useAccess()
  const location = useLocation()
  const navigate = useNavigate()
  const params = useParams()
  const [searchParams] = useSearchParams()
  const [pageExtras, setPageExtras] = useState<Partial<PageContext>>({})

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [status, setStatus] = useState("Thinking…")
  const [sessionId, setSessionId] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_SESSION_KEY),
  )
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(true)

  const urlSellerIds = useMemo(() => {
    const raw = searchParams.get("sellers")
    return raw ? raw.split(",").map((id) => id.trim()).filter(Boolean) : undefined
  }, [searchParams])

  const pageContext = useMemo<PageContext>(
    () => ({
      pathname: location.pathname,
      search: location.search,
      page: pageExtras.page ?? inferPage(location.pathname),
      sellerId: params.sellerId ?? pageExtras.sellerId,
      sellerName: pageExtras.sellerName,
      gameId: searchParams.get("gameId") ?? pageExtras.gameId ?? undefined,
      gameName: pageExtras.gameName,
      selectedSellerIds: pageExtras.selectedSellerIds ?? urlSellerIds,
      selectedSellerNames: pageExtras.selectedSellerNames,
    }),
    [
      location.pathname,
      location.search,
      pageExtras,
      params.sellerId,
      searchParams,
      urlSellerIds,
    ],
  )

  const refreshSessions = useCallback(async () => {
    if (!canManage) {
      setSessionsLoading(false)
      return
    }
    setSessionsLoading(true)
    try {
      setSessions(await fetchChatSessions())
    } catch {
      setSessions([])
    } finally {
      setSessionsLoading(false)
    }
  }, [canManage])

  const loadSession = useCallback(async (nextSessionId: string) => {
    setIsLoading(true)
    try {
      const payload = await fetchChatSession(nextSessionId)
      setSessionId(nextSessionId)
      localStorage.setItem(ACTIVE_SESSION_KEY, nextSessionId)
      setMessages(payload.messages)
    } catch (error) {
      toast.error("Could not load that chat", {
        description: (error as Error).message,
      })
    } finally {
      setIsLoading(false)
    }
  }, [])

  const startNewChat = useCallback(async () => {
    try {
      const session = await createChatSession()
      setSessionId(session.id)
      localStorage.setItem(ACTIVE_SESSION_KEY, session.id)
      setMessages([])
      await refreshSessions()
    } catch (error) {
      toast.error("Could not start a new chat", {
        description: (error as Error).message,
      })
    }
  }, [refreshSessions])

  useEffect(() => {
    void refreshSessions()
  }, [refreshSessions])

  useEffect(() => {
    if (!canManage || !sessionId) return
    void loadSession(sessionId)
  }, [canManage]) // eslint-disable-line react-hooks/exhaustive-deps -- load the stored chat once access is known

  const executeAction = useCallback(
    (action: ChatAction) => {
      if (action.type === "navigate") {
        const currentPath = `${location.pathname}${location.search}`
        if (isSameAppDestination(currentPath, action.path)) return
        navigate(action.path)
      }
    },
    [location.pathname, location.search, navigate],
  )

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || isLoading) return

      const userMessage: ChatMessage = {
        id: newId(),
        role: "user",
        content: trimmed,
      }

      setMessages((prev) => [...prev, userMessage])
      setStatus("Thinking…")
      setIsLoading(true)

      try {
        const history = [...messages, userMessage].map((m) => ({
          role: m.role,
          content: m.content,
        }))

        const { message, actions, sessionId: nextSessionId } =
          await sendChatMessage(history, pageContext, sessionId, setStatus)

        if (nextSessionId && nextSessionId !== sessionId) {
          setSessionId(nextSessionId)
          localStorage.setItem(ACTIVE_SESSION_KEY, nextSessionId)
        }

        setMessages((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            content: message,
            actions: actions.length > 0 ? actions : undefined,
          },
        ])

        void refreshSessions()
      } catch (error) {
        const errMsg =
          error instanceof Error ? error.message : "Something went wrong"
        setMessages((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            content: `Sorry, that didn't work: ${errMsg}`,
          },
        ])
      } finally {
        setIsLoading(false)
      }
    },
    [isLoading, messages, pageContext, refreshSessions, sessionId],
  )

  const removeSession = useCallback(
    async (targetSessionId: string) => {
      try {
        await deleteChatSession(targetSessionId)
        if (sessionId === targetSessionId) {
          setSessionId(null)
          localStorage.removeItem(ACTIVE_SESSION_KEY)
          setMessages([])
        }
        await refreshSessions()
      } catch (error) {
        toast.error("Could not delete that chat", {
          description: (error as Error).message,
        })
      }
    },
    [refreshSessions, sessionId],
  )

  const value = useMemo(
    () => ({
      messages,
      isLoading,
      status,
      sendMessage,
      executeAction,
      pageContext,
      sessionId,
      sessions,
      sessionsLoading,
      loadSession,
      startNewChat,
      removeSession,
    }),
    [
      messages,
      isLoading,
      status,
      sendMessage,
      executeAction,
      pageContext,
      sessionId,
      sessions,
      sessionsLoading,
      loadSession,
      startNewChat,
      removeSession,
    ],
  )

  return (
    <PageExtrasContext.Provider value={setPageExtras}>
      <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
    </PageExtrasContext.Provider>
  )
}

export function useChat() {
  const ctx = useContext(ChatContext)
  if (!ctx) {
    throw new Error("useChat must be used within ChatProvider")
  }
  return ctx
}
