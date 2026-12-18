// Tipe domain donatur/donasi, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useDonationPlansList } from '@/hooks/useDonationPlans'
import type { useDonationsList } from '@/hooks/useDonations'
import type { useDonor, useDonorsList } from '@/hooks/useDonors'

export type Donor = NonNullable<ReturnType<typeof useDonor>['data']>['data']
export type DonorListItem = NonNullable<ReturnType<typeof useDonorsList>['data']>['data'][number]
export type Donation = NonNullable<ReturnType<typeof useDonationsList>['data']>['data'][number]
export type DonationStatus = Donation['status']
export type DonationMethod = Donation['method']
export type DonationPurpose = Donation['purpose']
export type DonationPlan = NonNullable<ReturnType<typeof useDonationPlansList>['data']>['data'][number]
export type PlanFrequency = DonationPlan['frequency']
