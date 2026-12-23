import { BrowserRouter, Route, Routes } from 'react-router'

import { VerifyPage } from './verify/VerifyPage'

// Halaman depan (tampilan dan formulir daftar) menyusul.
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/verifikasi" element={<VerifyPage />} />
        <Route path="*" element={<Page title="Takmirin" />} />
      </Routes>
    </BrowserRouter>
  )
}

function Page({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-6">
      <h1 className="text-2xl font-bold">{title}</h1>
    </main>
  )
}
