import { ComingSoon } from '@/components/layout/ComingSoon'
import { useHealth } from '@/hooks/useHealth'

export function Component() {
  const { status, db, version, isLoading, isError } = useHealth()
  return (
    <>
      <ComingSoon title="Beranda" />
      <p className="mx-auto max-w-xl px-4 text-sm" data-testid="health">
        {isLoading
          ? 'memeriksa API…'
          : isError
            ? 'API tidak terjangkau'
            : `API: ${status} · db: ${db} · ${version}`}
      </p>
    </>
  )
}
