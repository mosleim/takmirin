import { FormField } from '@/components/form'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useUpdateOrganizationProfile } from '@/hooks/useOrganizationProfile'
import { LogoUploader } from './LogoUploader'
import { profileSchema, profileToRequest, profileToValues } from './profileSchema'
import type { OrgProfile } from './types'

const FORM_ID = 'org-profile-form'

/** Form profil organisasi + logo. Tombol simpan di bilah lengket bawah. */
export function ProfileForm({ org }: { org: OrgProfile }) {
  const update = useUpdateOrganizationProfile()
  const form = useZodForm(profileSchema, { defaultValues: profileToValues(org) })
  const { errors, isDirty } = form.formState

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const res = await update.mutateAsync({ data: profileToRequest(v) })
      form.reset(profileToValues(res.data))
    } catch (err) {
      applyApiErrors(form, err)
    }
  })

  return (
    <div className="max-w-2xl space-y-4">
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Logo</h2>
        <LogoUploader logoUrl={org.logo_url} />
      </Card>
      <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4">
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Identitas</h2>
          <FormField label="Nama organisasi" required error={errors.name?.message}>
            <Input autoComplete="organization" {...form.register('name')} />
          </FormField>
          <FormField
            label="Singkatan"
            required
            hint="Dipakai pada token {ORG} di nomor surat, mis. AHK."
            error={errors.short_name?.message}
          >
            <Input autoComplete="off" className="uppercase" {...form.register('short_name')} />
          </FormField>
        </Card>
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Kontak</h2>
          <FormField label="Alamat" error={errors.address?.message}>
            <Textarea rows={3} autoComplete="street-address" {...form.register('address')} />
          </FormField>
          <FormField label="Telepon" hint="Contoh: 0274 123456" error={errors.phone?.message}>
            <Input type="tel" inputMode="tel" autoComplete="tel" {...form.register('phone')} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" inputMode="email" autoComplete="email" {...form.register('email')} />
          </FormField>
          <FormField label="Situs web" hint="Contoh: https://alhikmah.example" error={errors.website?.message}>
            <Input type="url" inputMode="url" autoComplete="url" {...form.register('website')} />
          </FormField>
        </Card>
        <StickyActionBar>
          <Button type="submit" size="lg" loading={update.isPending} disabled={!isDirty}>
            Simpan perubahan
          </Button>
        </StickyActionBar>
      </form>
    </div>
  )
}
