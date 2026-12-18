import { ArrowLeft, Camera, Pencil, Trash2, Briefcase } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { MemberFormSheet } from '@/components/organisasi/MemberFormSheet'
import { GENDER_LABEL, STATUS_LABEL } from '@/components/organisasi/memberSchema'
import { useIsLimitedMember } from '@/components/organisasi/useMemberView'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { FileDropzone } from '@/components/ui/FileDropzone'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Tabs } from '@/components/ui/Tabs'
import { useCan } from '@/hooks/useCan'
import { useDeleteMember, useMember, useUploadMemberPhoto } from '@/hooks/useMembers'
import { formatDate } from '@/lib/format'
import type { Member } from '@/components/organisasi/types'

const TABS = [
  { value: 'data', label: 'Data' },
  { value: 'jabatan', label: 'Jabatan' },
]

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
      <dt className="text-sm text-muted sm:w-44 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-base font-medium break-words">{value || '-'}</dd>
    </div>
  )
}

function DataTab({ m, limited }: { m: Member; limited: boolean }) {
  if (limited) {
    return (
      <Card>
        <dl className="divide-y divide-border">
          <Row label="Nama lengkap" value={m.full_name} />
          <Row label="Jabatan" value={m.positions.map((p) => p.title).join(', ')} />
        </dl>
        <p className="mt-3 text-sm text-muted">Data kontak hanya dapat dilihat oleh pengurus.</p>
      </Card>
    )
  }
  return (
    <Card>
      <dl className="divide-y divide-border">
        <Row label="Nama lengkap" value={m.full_name} />
        <Row label="Nomor anggota" value={m.member_no} />
        <Row
          label="Jenis kelamin"
          value={m.gender === 'L' || m.gender === 'P' ? GENDER_LABEL[m.gender] : null}
        />
        <Row label="Tanggal lahir" value={m.birth_date ? formatDate(m.birth_date) : null} />
        <Row label="Telepon" value={m.phone} />
        <Row label="Email" value={m.email} />
        <Row label="Alamat" value={m.address} />
        <Row label="Tanggal bergabung" value={m.join_date ? formatDate(m.join_date) : null} />
        <Row label="Status" value={STATUS_LABEL[m.status ?? 'active']} />
      </dl>
    </Card>
  )
}

function PositionsTab({ m }: { m: Member }) {
  if (m.positions.length === 0)
    return (
      <EmptyState
        icon={Briefcase}
        title="Belum memegang jabatan"
        description="Jabatan ditetapkan dari halaman Struktur."
      />
    )
  return (
    <Card padded={false}>
      <ul className="divide-y divide-border" aria-label="Jabatan saat ini">
        {m.positions.map((p) => (
          <li key={p.position_id} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="min-w-0 font-semibold">{p.title}</span>
            <Badge tone="success">Aktif</Badge>
          </li>
        ))}
      </ul>
      <p className="border-t border-border px-4 py-3 text-sm text-muted">
        Riwayat lengkap tiap periode dapat dilihat di halaman{' '}
        <Link to="/organisasi/struktur" className="font-semibold text-primary underline">
          Struktur
        </Link>
        .
      </p>
    </Card>
  )
}

function PhotoSheet({ member, open, onClose }: { member: Member; open: boolean; onClose: () => void }) {
  const upload = useUploadMemberPhoto()
  const [file, setFile] = useState<File | null>(null)
  const close = () => {
    setFile(null)
    onClose()
  }
  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Foto anggota"
      description="Ambil foto dengan kamera atau pilih dari galeri. Ukuran maksimal 5 MB."
      footer={
        <>
          <Button
            size="lg"
            disabled={!file}
            loading={upload.isPending}
            onClick={async () => {
              if (!file) return
              await upload.mutateAsync({ id: member.id, data: { file } })
              close()
            }}
          >
            Simpan foto
          </Button>
          <Button variant="secondary" size="lg" onClick={close} disabled={upload.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <div className="pb-2">
        <FileDropzone
          accept="image/*"
          capture="user"
          maxSize={5 * 1024 * 1024}
          label="Ambil atau pilih foto"
          hint="JPG atau PNG"
          onChange={setFile}
        />
      </div>
    </BottomSheet>
  )
}

export function Component() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'jabatan' ? 'jabatan' : 'data'
  const canWrite = useCan('members:write')
  const limited = useIsLimitedMember()
  const query = useMember(id)
  const del = useDeleteMember()
  const [editOpen, setEditOpen] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const m = query.data?.data

  return (
    <>
      <Link
        to="/organisasi/anggota"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua anggota
      </Link>

      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat anggota" className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : query.error || !m ? (
        <ErrorState
          title="Anggota tidak dapat dimuat"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <Card className="flex items-center gap-4">
            <Avatar name={m.full_name} src={m.photo_url} size="lg" className="size-20 text-2xl" />
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-bold break-words" data-testid="member-name">
                {m.full_name}
              </h1>
              {m.member_no && !limited && <p className="text-sm text-muted tabular">No. {m.member_no}</p>}
              <div className="mt-1 flex flex-wrap gap-2">
                {!limited && (
                  <Badge tone={m.status === 'inactive' ? 'neutral' : 'success'}>
                    {STATUS_LABEL[m.status ?? 'active']}
                  </Badge>
                )}
                {m.positions.slice(0, 2).map((p) => (
                  <Badge key={p.position_id} tone="primary">
                    {p.title}
                  </Badge>
                ))}
              </div>
            </div>
          </Card>

          <Tabs
            className="mt-4 mb-4"
            label="Bagian anggota"
            items={TABS}
            value={tab}
            onChange={(v) => setParams(v === 'data' ? {} : { tab: v }, { replace: true })}
          />
          {tab === 'data' ? <DataTab m={m} limited={limited} /> : <PositionsTab m={m} />}

          {canWrite && (
            <>
              <StickyActionBar>
                <Button size="lg" block className="md:w-auto" onClick={() => setEditOpen(true)}>
                  <Pencil aria-hidden className="size-5" />
                  Ubah data
                </Button>
                <div className="grid grid-cols-2 gap-2 md:flex">
                  <Button variant="secondary" size="lg" onClick={() => setPhotoOpen(true)}>
                    <Camera aria-hidden className="size-5" />
                    Foto
                  </Button>
                  <Button variant="secondary" size="lg" onClick={() => setDelOpen(true)}>
                    <Trash2 aria-hidden className="size-5 text-danger-text" />
                    Hapus
                  </Button>
                </div>
              </StickyActionBar>
              <MemberFormSheet open={editOpen} onClose={() => setEditOpen(false)} member={m} />
              <PhotoSheet member={m} open={photoOpen} onClose={() => setPhotoOpen(false)} />
              <ConfirmDialog
                open={delOpen}
                title="Hapus anggota?"
                description={`${m.full_name} akan dihapus dari daftar anggota. Tindakan ini tidak dapat dibatalkan.`}
                confirmLabel="Ya, hapus"
                loading={del.isPending}
                onCancel={() => setDelOpen(false)}
                onConfirm={async () => {
                  await del.mutateAsync({ id: m.id })
                  setDelOpen(false)
                  navigate('/organisasi/anggota', { replace: true })
                }}
              />
            </>
          )}
        </>
      )}
    </>
  )
}
