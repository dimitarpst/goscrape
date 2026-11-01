import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom"
import { AccessProvider, useAccess } from "@/context/AccessContext"
import { ChatProvider } from "@/context/ChatContext"
import { AskPage } from "@/pages/AskPage"
import { AuthPage } from "@/pages/AuthPage"
import { ChangesPage } from "@/pages/ChangesPage"
import { HomePage } from "@/pages/HomePage"
import { SellerPage } from "@/pages/SellerPage"
import { SellersPage } from "@/pages/SellersPage"
import { SignInPage } from "@/pages/SignInPage"

/** Signed-out visitors see the sign-in screen; the emailed link lands on /auth whatever the state. */
function Gate({ children }: { children: React.ReactNode }) {
  const { status } = useAccess()
  const location = useLocation()
  if (location.pathname === "/auth") return <AuthPage />
  if (status === "loading") return null
  if (status === "denied") return <SignInPage />
  // A short fade whenever the screen changes.
  return (
    <div key={location.pathname} className="animate-enter">
      {children}
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AccessProvider>
        <Gate>
          <ChatProvider>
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
          </ChatProvider>
        </Gate>
      </AccessProvider>
    </BrowserRouter>
  )
}

export default App
