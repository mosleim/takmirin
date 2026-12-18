import { useEffect } from 'react'
import { Controller } from 'react-hook-form'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Switch } from '@/components/ui/Switch'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useUserMutations } from '@/hooks/useUsersAdmin'
import type { AdminUser } from './types'
import { createUserSchema, editUserSchema, emptyUserValues, userToValues } from './userSchema'
import { ROLE_LABEL, ROLES } from './userLabels'

const FORM_ID = 'user-form'

export interface UserFormSheetProps {
  open: boolean
  onClose: () => void
  /** Tanpa `user` = tambah pengguna. */
  user?: AdminUser
  /** Id pengguna yang sedang login: tidak boleh menonaktifkan/mengubah role diri sendiri. */
  selfId?: string
}

/** Tambah/ubah pengguna dalam BottomSheet. Email tetap saat ubah; sandi awal hanya saat tambah. */
export function UserFormSheet({ open, onClose, user, selfId }: UserFormSheetProps) {
  const { create, update } = useUserMutations()
  const editing = !!user
  const isSelf = !!user && user.id === selfId
  const form = useZodForm(editing ? editUserSchema : createUserSchema, {
    defaultValues: user ? userToValues(user) : emptyUserValues,
  })
  const { errors } = form.formState
  const pending = create.isPending || update.isPending

  useEffect(() => {
    if (open) form.reset(user ? userToValues(user) : emptyUserValues)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.id])

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      if (user) {
        await update.mutateAsync({
          id: user.id,
          data: { full_name: v.full_name, ...(isSelf ? {} : { role: v.role, is_active: v.is_active }) },
        })
      } else {
        await create.mutateAsync({
          data: { email: v.email, full_name: v.full_name, role: v.role, password: v.password },
        })
      }
      onClose()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editing ? 'Ubah pengguna' : 'Tambah pengguna'}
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
        <FormField
          label="Email"
          required
          hint={editing ? 'Email tidak dapat diubah.' : 'Dipakai untuk masuk.'}
          error={errors.email?.message}
        >
          <Input type="email" inputMode="email" autoComplete="off" readOnly={editing} {...form.register('email')} />
        </FormField>
        <FormField
          label="Peran"
          required
          hint={isSelf ? 'Anda tidak dapat mengubah peran sendiri.' : undefined}
          error={errors.role?.message}
        >
          <Select disabled={isSelf} {...form.register('role')}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </FormField>
        {!editing && (
          <FormField
            label="Kata sandi awal"
            required
            hint="Minimal 8 karakter. Sampaikan ke pengguna; ia dapat menggantinya di Profil."
            error={errors.password?.message}
          >
            <Input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} {...form.register('password')} />
          </FormField>
        )}
        {editing && (
          <Controller
            control={form.control}
            name="is_active"
            render={({ field }) => (
              <Switch
                checked={field.value}
                onChange={field.onChange}
                disabled={isSelf}
                label="Akun aktif"
                hint={isSelf ? 'Anda tidak dapat menonaktifkan akun sendiri.' : 'Akun nonaktif tidak bisa masuk.'}
              />
            )}
          />
        )}
      </form>
    </BottomSheet>
  )
}
