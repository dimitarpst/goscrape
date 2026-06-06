import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import {
  sendChatMessage,
  type ChatAction,
  type ChatMessage,
  type PageContext,
} from "@/lib/chat"

interface ChatContextValue {
  messages: ChatMessage[]
  isLoading: boolean
  widgetOpen: boolean
  setWidgetOpen: (open: boolean) => void
  sendMessage: (text: string) => Promise<void>
  clearMessages: () => void
  executeAction: (action: ChatAction) => void
  pageContext: PageContext
}

const ChatContext = createContext<ChatContextValue | null>(null)

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const params = useParams()
  const [searchParams] = useSearchParams()

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm your goscrape assistant. Ask me about sellers, snapshots, best deals, or price changes — I can pull live data and open the right page for you.",
    },
  ])
  const [isLoading, setIsLoading] = useState(false)
  const [widgetOpen, setWidgetOpen] = useState(false)

  const pageContext = useMemo<PageContext>(
    () => ({
      pathname: location.pathname,
      search: location.search,
      sellerId: params.sellerId,
      gameId: searchParams.get("gameId") ?? undefined,
    }),
    [location.pathname, location.search, params.sellerId, searchParams],
  )

  const executeAction = useCallback(
    (action: ChatAction) => {
      if (action.type === "navigate") {
        navigate(action.path)
        setWidgetOpen(false)
        toast.success(action.label)
      }
    },
    [navigate],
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

        const { message, actions } = await sendChatMessage(history, pageContext)

        setMessages((prev) => [
          ...prev,
          {
            id: newId(),
            role: "assistant",
            content: message,
            actions: actions.length > 0 ? actions : undefined,
          },
        ])

        if (actions.length === 1) {
          executeAction(actions[0])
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
    [executeAction, isLoading, messages, pageContext],
  )

  const clearMessages = useCallback(() => {
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        content:
          "Chat cleared. What would you like to know about your seller data?",
      },
    ])
  }, [])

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
    }),
    [
      messages,
      isLoading,
      widgetOpen,
      sendMessage,
      clearMessages,
      executeAction,
      pageContext,
    ],
  )

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

export function useChat() {
  const ctx = useContext(ChatContext)
  if (!ctx) {
    throw new Error("useChat must be used within ChatProvider")
  }
  return ctx
}
