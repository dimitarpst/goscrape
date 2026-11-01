import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom"
import { Wordmark } from "@/components/Wordmark"
import { AccessProvider, useAccess } from "@/context/AccessContext"
import { ChatProvider } from "@/context/ChatContext"
import { AskPage } from "@/pages/AskPage"
import { ChangesPage } from "@/pages/ChangesPage"
import { HomePage } from "@/pages/HomePage"
import { SellerPage } from "@/pages/SellerPage"
import { SellersPage } from "@/pages/SellersPage"

function Gate({ children }: { children: React.ReactNode }) {
  const { status } = useAccess()
  if (status === "loading") return null
  if (status === "denied") {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-6 px-6 text-center">
        <Wordmark />
        <p className="max-w-xs text-base text-muted-foreground">
          Open your invitation link to continue.
        </p>
      </main>
    )
  }
  return <>{children}</>
}

function App() {
  return (
    <BrowserRouter>
      <AccessProvider>
        <Gate>
          <ChatProvider>
            <div className="mx-auto w-full max-w-lg px-4">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/market" element={<HomePage />} />
                <Route path="/sellers" element={<SellersPage />} />
                <Route path="/seller/:sellerId" element={<SellerPage />} />
                <Route path="/seller/:sellerId/compare" element={<ChangesPage />} />
                <Route path="/ask" element={<AskPage />} />
                <Route path="/chat" element={<AskPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </ChatProvider>
        </Gate>
      </AccessProvider>
    </BrowserRouter>
  )
}

export default App
