import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

const AccessContext = createContext({ canManage: false })

export function AccessProvider({ children }: { children: ReactNode }) {
  const [canManage, setCanManage] = useState(false)
  useEffect(() => {
    let active = true
    fetch("/api/access")
      .then((response) => response.ok ? response.json() : { canManage: false })
      .then((access) => { if (active) setCanManage(access.canManage === true) })
      .catch(() => {})
    return () => { active = false }
  }, [])
  return <AccessContext.Provider value={{ canManage }}>{children}</AccessContext.Provider>
}

export function useAccess() { return useContext(AccessContext) }
