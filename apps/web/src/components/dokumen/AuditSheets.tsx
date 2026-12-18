import { useEffect, useState } from 'react'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Select } from '@/components/ui/Select'
import { formatDateTime } from '@/lib/format'
import { AuditActionBadge } from './DocumentBadges'
import { AUDIT_ACTION_LABEL, ENTITY_LABEL, entityLabel } from './labels'
import type { AuditLog } from './types'

export interface AuditFilter {
  entity_type: string
  action: string
  from: string
  to: string
}

/** Sheet filter log audit: jenis entitas, aksi, dan rentang tanggal (disimpan ke URL oleh halaman). */
export function AuditFilterSheet({
  open,
  onClose,
  value,
  onApply,
}: {
  open: boolean
  onClose: () => void
  value: AuditFilter
  onApply: (v: AuditFilter) => void
}) {
  const [v, setV] = useState(value)
  useEffect(() => {
    if (open) setV(value)
  }, [open, value])
  const invalid = !!v.from && !!v.to && v.to < v.from
  const set = (k: keyof AuditFilter) => (e: { target: { value: string } }) =>
    setV((p) => ({ ...p, [k]: e.target.value }))

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Filter jejak audit"
      footer={
        <>
          <Button
            size="lg"
            disabled={invalid}
            onClick={() => {
              onApply(v)
              onClose()
            }}
          >
            Terapkan
          </Button>
          <Button
            variant="secondary"
            size="lg"
            onClick={() => {
              onApply({ entity_type: '', action: '', from: '', to: '' })
              onClose()
            }}
          >
            Atur ulang
          </Button>
        </>
      }
    >
      <div className="space-y-4 pb-2">
        <FormField label="Jenis data">
          <Select value={v.entity_type} onChange={set('entity_type')}>
            <option value="">Semua jenis</option>
            {Object.entries(ENTITY_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Aksi">
          <Select value={v.action} onChange={set('action')}>
            <option value="">Semua aksi</option>
            {Object.entries(AUDIT_ACTION_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Dari tanggal">
          <DateInput value={v.from} onChange={set('from')} />
        </FormField>
        <FormField
          label="Sampai tanggal"
          error={invalid ? 'Tanggal akhir tidak boleh sebelum tanggal awal' : undefined}
        >
          <DateInput value={v.to} min={v.from || undefined} onChange={set('to')} />
        </FormField>
      </div>
    </BottomSheet>
  )
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-sm font-medium break-words">{value || '-'}</dd>
    </div>
  )
}

/** Detail satu entri audit, termasuk perubahan (`changes`) sebagai JSON terformat. */
export function AuditDetailSheet({ log, onClose }: { log: AuditLog | null; onClose: () => void }) {
  return (
    <BottomSheet
      open={!!log}
      onClose={onClose}
      title="Detail aktivitas"
      footer={
        <Button variant="secondary" size="lg" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      {log && (
        <div className="pb-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <AuditActionBadge action={log.action} />
            <span className="text-sm text-muted">{entityLabel(log.entity_type)}</span>
          </div>
          <p className="font-semibold break-words">{log.summary}</p>
          <dl className="mt-2 divide-y divide-border">
            <Row label="Pelaku" value={log.actor_name} />
            <Row label="Waktu" value={formatDateTime(log.created_at)} />
            <Row label="ID data" value={log.entity_id} />
            <Row label="Alamat IP" value={log.ip} />
            <Row label="Perangkat" value={log.user_agent} />
            <Row label="ID permintaan" value={log.request_id} />
          </dl>
          <h3 className="mt-3 mb-1 text-sm font-semibold">Perubahan</h3>
          {log.changes && Object.keys(log.changes).length > 0 ? (
            <pre
              tabIndex={0}
              aria-label="Rincian perubahan"
              className="max-h-64 overflow-auto rounded-md bg-bg p-3 font-mono text-xs break-words whitespace-pre-wrap"
            >
              {JSON.stringify(log.changes, null, 2)}
            </pre>
          ) : (
            <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted">
              Tidak ada rincian perubahan tercatat.
            </p>
          )}
        </div>
      )}
    </BottomSheet>
  )
}
