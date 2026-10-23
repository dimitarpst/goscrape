import { BrowserRouter, Route, Routes } from "react-router-dom"
import { ChatWidgetGate } from "@/components/chat/ChatWidgetGate"
import { Layout } from "@/components/Layout"
import { ChatProvider } from "@/context/ChatContext"
import { AccessProvider } from "@/context/AccessContext"
import { ChatPage } from "@/pages/ChatPage"
import { ComparePage } from "@/pages/ComparePage"
import { HomePage } from "@/pages/HomePage"
import { MarketPage } from "@/pages/MarketPage"
import { SellerPage } from "@/pages/SellerPage"

function App() {
  return (
    <BrowserRouter>
      <AccessProvider>
      <ChatProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/market" element={<MarketPage />} />
            <Route path="/seller/:sellerId" element={<SellerPage />} />
            <Route path="/seller/:sellerId/compare" element={<ComparePage />} />
          </Routes>
        </Layout>
        <ChatWidgetGate />
      </ChatProvider>
      </AccessProvider>
    </BrowserRouter>
  )
}

export default App
