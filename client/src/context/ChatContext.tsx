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
  widgetOpen: boolean
  setWidgetOpen: (open: boolean) => void
  sendMessage: (text: string) => Promise<void>
  clearMessages: () => Promise<void>
  executeAction: (action: ChatAction) => void
  pageContext: PageContext
  sessionId: string | null
  sessions: ChatSessionSummary[]
  sessionsLoading: boolean
  loadSession: (sessionId: string) => Promise<void>
  startNewChat: () => Promise<void>
  removeSession: (sessionId: string) => Promise<void>
  refreshSessions: () => Promise<void>
}

const ChatContext = createContext<ChatContextValue | null>(null)
const PageExtrasContext = createContext<(extras: Partial<PageContext>) => void>(
  () => {},
)

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function welcomeMessage(): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    content:
      "Hi! I'm your goscrape assistant. Ask me about sellers, snapshots, best deals, pack combos, or price changes — I can pull live data, do the math, and open the right page for you.",
  }
}

function inferPage(pathname: string): PageContext["page"] {
  if (pathname === "/market") return "market"
  if (pathname === "/chat") return "chat"
  if (pathname.endsWith("/compare")) return "compare"
  if (pathname.startsWith("/seller/")) return "seller"
  return "home"
}

export function useRegisterPageContext(extras: Partial<PageContext>) {
  const setExtras = useContext(PageExtrasContext)

  useEffect(() => {
    setExtras(extras)
    return () => setExtras({})
  }, [extras, setExtras])
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { canManage } = useAccess()
  const location = useLocation()
  const navigate = useNavigate()
  const params = useParams()
  const [searchParams] = useSearchParams()
  const [pageExtras, setPageExtras] = useState<Partial<PageContext>>({})

  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage()])
  const [isLoading, setIsLoading] = useState(false)
  const [widgetOpen, setWidgetOpen] = useState(false)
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
    if (!canManage) { setSessionsLoading(false); return }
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
      setMessages(
        payload.messages.length > 0 ? payload.messages : [welcomeMessage()],
      )
    } catch (error) {
      toast.error("Could not load chat", {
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
      setMessages([welcomeMessage()])
      await refreshSessions()
    } catch (error) {
      toast.error("Could not start new chat", {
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
  }, [canManage]) // eslint-disable-line react-hooks/exhaustive-deps -- load stored session after admin access is known

  const executeAction = useCallback(
    (action: ChatAction) => {
      if (action.type === "navigate") {
        const currentPath = `${location.pathname}${location.search}`
        if (isSameAppDestination(currentPath, action.path)) return

        navigate(action.path)
        toast.success(action.label)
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
      setIsLoading(true)

      try {
        const history = [...messages, userMessage]
          .filter((m) => m.id !== "welcome")
          .map((m) => ({ role: m.role, content: m.content }))

        const { message, actions, sessionId: nextSessionId } =
          await sendChatMessage(history, pageContext, sessionId)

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

        const navAction = actions.find((action) => action.type === "navigate")
        if (navAction) {
          const currentPath = `${location.pathname}${location.search}`
          if (!isSameAppDestination(currentPath, navAction.path)) {
            executeAction(navAction)
          }
        }
      } catch (error) {
        const errMsg =
          error instanceof Error ? error.message : "Something went wrong"
        setMessages((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            content: `Sorry, I hit an error: ${errMsg}`,
          },
        ])
      } finally {
        setIsLoading(false)
      }
    },
    [
      executeAction,
      isLoading,
      location.pathname,
      location.search,
      messages,
      pageContext,
      refreshSessions,
      sessionId,
    ],
  )

  const clearMessages = useCallback(async () => {
    await startNewChat()
  }, [startNewChat])

  const removeSession = useCallback(
    async (targetSessionId: string) => {
      try {
        await deleteChatSession(targetSessionId)
        if (sessionId === targetSessionId) {
          await startNewChat()
        }
        await refreshSessions()
        toast.success("Chat deleted")
      } catch (error) {
        toast.error("Could not delete chat", {
          description: (error as Error).message,
        })
      }
    },
    [refreshSessions, sessionId, startNewChat],
  )

  const value = useMemo(
    () => ({
      messages,
      isLoading,
      widgetOpen,
      setWidgetOpen,
      sendMessage,
      clearMessages,
      executeAction,
      pageContext,
      sessionId,
      sessions,
      sessionsLoading,
      loadSession,
      startNewChat,
      removeSession,
      refreshSessions,
    }),
    [
      messages,
      isLoading,
      widgetOpen,
      sendMessage,
      clearMessages,
      executeAction,
      pageContext,
      sessionId,
      sessions,
      sessionsLoading,
      loadSession,
      startNewChat,
      removeSession,
      refreshSessions,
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
