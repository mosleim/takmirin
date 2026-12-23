import { BrowserRouter, Route, Routes } from 'react-router'

// Isi kedua rute menyusul: formulir daftar, halaman verifikasi, dan tampilan halaman depan.
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/verifikasi" element={<Page title="Verifikasi pendaftaran" />} />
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
