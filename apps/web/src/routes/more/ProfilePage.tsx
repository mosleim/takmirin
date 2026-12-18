import { z } from 'zod'
import { useSearchParams } from 'react-router'
import { FormField } from '@/components/form'
import { ProfilePushPanel } from '@/components/more/ProfilePushPanel'
import { ProfileSignaturePanel } from '@/components/more/ProfileSignaturePanel'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Tabs } from '@/components/ui/Tabs'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useMe } from '@/hooks/useMe'
import { useChangeMyPassword, useUpdateProfile } from '@/hooks/useProfile'

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  anggota: 'Anggota',
}

const TABS = [
  { value: 'akun', label: 'Akun' },
  { value: 'keamanan', label: 'Keamanan' },
]

const nameSchema = z.object({
  full_name: z.string().trim().min(1, 'Nama wajib diisi').max(200, 'Nama terlalu panjang (maks. 200 karakter)'),
})

const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'Kata sandi saat ini wajib diisi'),
    new_password: z.string().min(8, 'Kata sandi baru minimal 8 karakter').max(128, 'Maksimal 128 karakter'),
    confirm: z.string().min(1, 'Ulangi kata sandi baru'),
  })
  .refine((v) => v.new_password === v.confirm, { path: ['confirm'], message: 'Kata sandi tidak sama' })

function AccountTab({ name }: { name: string }) {
  const update = useUpdateProfile()
  const form = useZodForm(nameSchema, { defaultValues: { full_name: name } })
  const { errors, isDirty } = form.formState
  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const res = await update.mutateAsync({ data: { full_name: values.full_name } })
      form.reset({ full_name: res.data.full_name })
    } catch (err) {
      applyApiErrors(form, err)
    }
  })
  return (
    <>
      <form id="profile-form" onSubmit={onSubmit} noValidate>
        <Card className="space-y-4">
          <FormField label="Nama lengkap" required error={errors.full_name?.message}>
            <Input autoComplete="name" {...form.register('full_name')} />
          </FormField>
        </Card>
        <StickyActionBar>
          <Button type="submit" size="lg" block loading={update.isPending} disabled={!isDirty}>
            Simpan perubahan
          </Button>
        </StickyActionBar>
      </form>
    </>
  )
}

function SecurityTab() {
  const change = useChangeMyPassword()
  const form = useZodForm(passwordSchema, {
    defaultValues: { current_password: '', new_password: '', confirm: '' },
  })
  const { errors } = form.formState
  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await change.mutateAsync({
        data: { current_password: values.current_password, new_password: values.new_password },
      })
      form.reset()
    } catch (err) {
      applyApiErrors(form, err)
    }
  })
  return (
    <form id="password-form" onSubmit={onSubmit} noValidate>
      <Card className="space-y-4">
        <FormField label="Kata sandi saat ini" required error={errors.current_password?.message}>
          <Input type="password" autoComplete="current-password" {...form.register('current_password')} />
        </FormField>
        <FormField
          label="Kata sandi baru"
          required
          hint="Minimal 8 karakter."
          error={errors.new_password?.message}
        >
          <Input type="password" autoComplete="new-password" {...form.register('new_password')} />
        </FormField>
        <FormField label="Ulangi kata sandi baru" required error={errors.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
        </FormField>
      </Card>
      <StickyActionBar>
        <Button type="submit" size="lg" block loading={change.isPending}>
          Ganti kata sandi
        </Button>
      </StickyActionBar>
    </form>
  )
}

export function Component() {
  const me = useMe().data?.data
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'keamanan' ? 'keamanan' : 'akun'

  return (
    <>
      <PageHeader title="Profil" />
      {!me ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <>
          <Card className="flex items-center gap-4">
            <Avatar name={me.user.full_name} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold" data-testid="profile-name">
                {me.user.full_name}
              </p>
              <p className="truncate text-sm text-muted" data-testid="profile-email">
                {me.user.email}
              </p>
              <Badge tone="primary" className="mt-1">
                {ROLE_LABEL[me.user.role] ?? me.user.role}
              </Badge>
            </div>
          </Card>

          <Tabs
            className="mt-4 mb-4"
            label="Bagian profil"
            items={TABS}
            value={tab}
            onChange={(v) => setParams(v === 'akun' ? {} : { tab: v }, { replace: true })}
          />

          {tab === 'akun' ? (
            <div className="space-y-4">
              <AccountTab key={me.user.full_name} name={me.user.full_name} />
              <ProfileSignaturePanel />
              <ProfilePushPanel />
            </div>
          ) : (
            <SecurityTab />
          )}
        </>
      )}
    </>
  )
}
