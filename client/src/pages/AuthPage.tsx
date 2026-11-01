import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Spinner } from "@/components/Spinner"
import { Wordmark } from "@/components/Wordmark"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/context/AccessContext"
import { createSession } from "@/lib/api"
import { DEFAULT_GAME_ID } from "@/types"

/**
 * Where the emailed link lands. The token sits in the URL fragment, so it is
 * never sent to any server by the browser; it is read once, handed to our API
 * to become the cookie, and cleared from the address bar. Then a short
 * "you're in" before Home, so arriving feels like arriving.
 */
export function AuthPage() {
  const navigate = useNavigate()
  const { refresh } = useAccess()
  const [link] = useState(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""))
    return { token: params.get("token") }
  })
  const [failure, setFailure] = useState<string | null>(null)
  const [signedInAs, setSignedInAs] = useState<string | null>(null)

  useEffect(() => {
    window.history.replaceState(null, "", "/auth")
    if (!link.token) return
    let cancelled = false
    let timer: number | undefined
    createSession(link.token)
      .then(async ({ email }) => {
        await refresh()
        if (cancelled) return
        setSignedInAs(email)
        timer = window.setTimeout(() => navigate("/", { replace: true }), 1400)
      })
      .catch((err: Error) => {
        if (!cancelled) setFailure(err.message)
      })
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [link.token, navigate, refresh])

  const error = failure ?? (link.token ? null : "This sign-in link is missing or has already been used.")

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col items-center px-6 pt-12 pb-10 text-center">
      <Wordmark />
      <div className="mt-auto mb-auto flex flex-col items-center gap-5 py-10">
        {error ? (
          <div className="animate-enter flex flex-col items-center gap-5">
            <p className="text-2xl leading-8 font-medium">That link didn't work</p>
            <p className="text-base text-muted-foreground">{error}</p>
            <Button variant="tonal" onClick={() => navigate("/", { replace: true })}>
              Back to sign in
            </Button>
          </div>
        ) : signedInAs ? (
          <div className="animate-enter flex flex-col items-center gap-5">
            <div className="grid size-28 place-items-center rounded-[29px] bg-surface-highest shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
              <CurrencyIcon gameId={DEFAULT_GAME_ID} size="hero" />
            </div>
            <div className="space-y-1">
              <p className="text-4xl leading-10 font-bold tracking-[-0.01em]">You're in</p>
              <p className="text-2xl leading-8 font-medium text-primary">Hello</p>
              <p className="pt-1 text-sm text-muted-foreground">Signed in as {signedInAs}</p>
            </div>
          </div>
        ) : (
          <>
            <Spinner className="size-6" />
            <p className="text-base text-muted-foreground">Signing you in…</p>
          </>
        )}
      </div>
    </main>
  )
}
