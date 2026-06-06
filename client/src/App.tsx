import { BrowserRouter, Route, Routes } from "react-router-dom"
import { Layout } from "@/components/Layout"
import { HomePage } from "@/pages/HomePage"
import { SellerPage } from "@/pages/SellerPage"

function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/seller/:sellerId" element={<SellerPage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}

export default App
