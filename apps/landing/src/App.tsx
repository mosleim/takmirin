import { BrowserRouter, Route, Routes } from 'react-router'

import { HomePage } from './home/HomePage'
import { VerifyPage } from './verify/VerifyPage'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/verifikasi" element={<VerifyPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
    </BrowserRouter>
  )
}
