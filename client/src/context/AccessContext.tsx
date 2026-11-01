import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { fetchAccess, signOut as signOutRequest, type AccessInfo } from "@/lib/api"

export type AccessStatus = "loading" | "admitted" | "denied"

interface AccessValue {
  status: AccessStatus
  canManage: boolean
  email: string | null
  turnstileSiteKey: string | null
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const AccessContext = createContext<AccessValue>({
  status: "loading",
  canManage: false,
  email: null,
  turnstileSiteKey: null,
  refresh: async () => {},
  signOut: async () => {},
})

export function AccessProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<AccessInfo | undefined>(undefined)

  const refresh = useCallback(async () => {
    try {
      setInfo(await fetchAccess())
    } catch {
      // A network problem surfaces on the screens themselves.
      setInfo({ canManage: true, email: null, turnstileSiteKey: null })
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const signOut = useCallback(async () => {
    await signOutRequest()
    await refresh()
  }, [refresh])

  const value = useMemo<AccessValue>(
    () => ({
      status: info === undefined ? "loading" : info.canManage ? "admitted" : "denied",
      canManage: info?.canManage === true,
      email: info?.email ?? null,
      turnstileSiteKey: info?.turnstileSiteKey ?? null,
      refresh,
      signOut,
    }),
    [info, refresh, signOut],
  )

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
}

export function useAccess() {
  return useContext(AccessContext)
}
