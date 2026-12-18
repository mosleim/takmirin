import { useLogout } from '@/hooks/useAuth'
import { useMe } from '@/hooks/useMe'

// PLACEHOLDER (tugas 05-core): 05-ui mengganti tampilan (panel tanda tangan, push, pasang aplikasi).
export function Component() {
  const user = useMe().data?.data.user
  const logout = useLogout()
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="text-xl font-semibold">Profil</h1>
      <p className="text-sm text-neutral-600">Halaman Profil belum dibuat (placeholder).</p>
      <p className="mt-3" data-testid="profile-email">
        {user?.full_name} · {user?.email} · {user?.role}
      </p>
      <button
        type="button"
        className="mt-3"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
      >
        Keluar
      </button>
    </main>
  )
}
