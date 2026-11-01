import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Spinner } from "@/components/Spinner"
import { Wordmark } from "@/components/Wordmark"
import { Button } from "@/components/ui/button"
import { useAccess } from "@/context/AccessContext"
import { createSession } from "@/lib/api"

/**
 * Where the emailed link lands. Supabase puts the tokens in the URL fragment;
 * the fragment is read once, handed to the server to become the cookie, and
 * cleared from the address bar.
 */
export function AuthPage() {
  const navigate = useNavigate()
  const { refresh } = useAccess()
  const [link] = useState(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""))
    return {
      token: params.get("access_token"),
      problem: params.get("error_description"),
    }
  })
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    window.history.replaceState(null, "", "/auth")
    if (!link.token) return
    let cancelled = false
    createSession(link.token)
      .then(async () => {
        await refresh()
        if (!cancelled) navigate("/", { replace: true })
      })
      .catch((err: Error) => {
        if (!cancelled) setFailure(err.message)
      })
    return () => {
      cancelled = true
    }
  }, [link.token, navigate, refresh])

  const error = failure ?? (link.token ? null : (link.problem ?? "This sign-in link is missing or has already been used."))

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col items-center px-6 pt-12 pb-10 text-center">
      <Wordmark />
      <div className="mt-auto mb-auto flex flex-col items-center gap-5 py-10">
        {error ? (
          <>
            <p className="text-2xl leading-8 font-medium">That link didn't work</p>
            <p className="text-base text-muted-foreground">{error}</p>
            <Button variant="tonal" onClick={() => navigate("/", { replace: true })}>
              Back to sign in
            </Button>
          </>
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
