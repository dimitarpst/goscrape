import { useState } from "react"
import { CurrencyIcon } from "@/components/CurrencyIcon"
import { Turnstile } from "@/components/Turnstile"
import { Wordmark } from "@/components/Wordmark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAccess } from "@/context/AccessContext"
import { requestSignInEmail } from "@/lib/api"
import { DEFAULT_GAME_ID } from "@/types"

/** The only door in: your email address, a Turnstile check, and a link in your inbox. */
export function SignInPage() {
  const { turnstileSiteKey } = useAccess()
  const [email, setEmail] = useState("")
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [captchaKey, setCaptchaKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)

  const needsCaptcha = Boolean(turnstileSiteKey)
  const ready = email.trim().length > 3 && (!needsCaptcha || captcha !== null) && !busy

  const submit = async () => {
    if (!ready) return
    setBusy(true)
    setError(null)
    try {
      await requestSignInEmail(email.trim(), captcha)
      setSentTo(email.trim())
    } catch (err) {
      setError((err as Error).message)
      setCaptcha(null)
      setCaptchaKey((value) => value + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col items-center px-6 pt-12 pb-10 text-center">
      <Wordmark />

      <div className="mt-auto mb-auto flex w-full flex-col items-center gap-6 py-10">
        <div className="grid size-28 place-items-center rounded-[29px] bg-surface-highest shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
          <CurrencyIcon gameId={DEFAULT_GAME_ID} size="hero" />
        </div>

        {sentTo ? (
          <>
            <div className="space-y-1">
              <p className="text-4xl leading-10 font-bold tracking-[-0.01em]">Check your email</p>
              <p className="pt-2 text-base text-muted-foreground">
                We sent a sign-in link to <span className="text-foreground">{sentTo}</span>. It
                works once and expires in an hour.
              </p>
            </div>
            <Button
              variant="text"
              size="sm"
              onClick={() => {
                setSentTo(null)
                setCaptcha(null)
                setCaptchaKey((value) => value + 1)
              }}
            >
              Use a different email
            </Button>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <p className="text-4xl leading-10 font-bold tracking-[-0.01em]">Sign in</p>
              <p className="pt-2 text-base text-muted-foreground">
                Type your email and we'll send you a link. No password.
              </p>
            </div>

            <form
              className="flex w-full flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                void submit()
              }}
            >
              <Input
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-14 bg-surface-high text-center"
                aria-invalid={error ? true : undefined}
              />
              {turnstileSiteKey && (
                <Turnstile siteKey={turnstileSiteKey} onToken={setCaptcha} resetKey={captchaKey} />
              )}
              <Button type="submit" size="lg" className="w-full" disabled={!ready}>
                {busy ? "Sending…" : "Email me a link"}
              </Button>
              {error && <p className="text-sm text-error">{error}</p>}
            </form>
          </>
        )}
      </div>
    </main>
  )
}
