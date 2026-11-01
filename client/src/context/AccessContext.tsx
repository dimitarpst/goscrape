import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

export type AccessStatus = "loading" | "admitted" | "denied"

const AccessContext = createContext<{ status: AccessStatus; canManage: boolean }>({
  status: "loading",
  canManage: false,
})

export function AccessProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AccessStatus>("loading")

  useEffect(() => {
    let active = true
    fetch("/api/access")
      .then((response) => (response.ok ? response.json() : null))
      .then((access: { canManage?: boolean } | null) => {
        if (!active) return
        // Only a clear "no" from the server shows the invitation message;
        // a network problem surfaces on the screens themselves.
        setStatus(access && access.canManage !== true ? "denied" : "admitted")
      })
      .catch(() => active && setStatus("admitted"))
    return () => {
      active = false
    }
  }, [])

  return (
    <AccessContext.Provider value={{ status, canManage: status === "admitted" }}>
      {children}
    </AccessContext.Provider>
  )
}

export function useAccess() {
  return useContext(AccessContext)
}
