import { useEffect } from 'react'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useCreateMember, useUpdateMember } from '@/hooks/useMembers'
import type { Member } from './types'
import {
  emptyMemberValues,
  memberSchema,
  memberToValues,
  valuesToRequest,
} from './memberSchema'

const FORM_ID = 'member-form'

export interface MemberFormSheetProps {
  open: boolean
  onClose: () => void
  /** Tanpa `member` = tambah anggota baru. */
  member?: Member
  onSaved?: (m: Member) => void
}

/** Form anggota (1 kolom) dalam BottomSheet; tombol Simpan di footer lengket sheet. */
export function MemberFormSheet({ open, onClose, member, onSaved }: MemberFormSheetProps) {
  const create = useCreateMember()
  const update = useUpdateMember()
  const form = useZodForm(memberSchema, {
    defaultValues: member ? memberToValues(member) : emptyMemberValues,
  })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (open) form.reset(member ? memberToValues(member) : emptyMemberValues)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.id])

  const onSubmit = form.handleSubmit(async (values) => {
    const data = valuesToRequest(values)
    try {
      const res = member
        ? await update.mutateAsync({ id: member.id, data })
        : await create.mutateAsync({ data })
      onSaved?.(res.data)
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={member ? 'Ubah data anggota' : 'Tambah anggota'}
      footer={
        <>
          <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
            Simpan
          </Button>
          <Button variant="secondary" size="lg" onClick={onClose} disabled={pending}>
            Batal
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
        <FormField label="Nama lengkap" required error={errors.full_name?.message}>
          <Input autoComplete="off" {...form.register('full_name')} />
        </FormField>
        <FormField label="Nomor anggota" error={errors.member_no?.message}>
          <Input autoComplete="off" {...form.register('member_no')} />
        </FormField>
        <FormField label="Jenis kelamin" error={errors.gender?.message}>
          <Select {...form.register('gender')}>
            <option value="">Belum diisi</option>
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </Select>
        </FormField>
        <FormField label="Tanggal lahir" error={errors.birth_date?.message}>
          <DateInput {...form.register('birth_date')} />
        </FormField>
        <FormField label="Telepon" hint="Contoh: 0812 3456 7890" error={errors.phone?.message}>
          <Input type="tel" inputMode="tel" autoComplete="off" {...form.register('phone')} />
        </FormField>
        <FormField label="Email" error={errors.email?.message}>
          <Input type="email" inputMode="email" autoComplete="off" {...form.register('email')} />
        </FormField>
        <FormField label="Alamat" error={errors.address?.message}>
          <Textarea rows={3} {...form.register('address')} />
        </FormField>
        <FormField label="Tanggal bergabung" error={errors.join_date?.message}>
          <DateInput {...form.register('join_date')} />
        </FormField>
        <FormField label="Status" required error={errors.status?.message}>
          <Select {...form.register('status')}>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </Select>
        </FormField>
      </form>
    </BottomSheet>
  )
}
