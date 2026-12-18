package donors

import "github.com/takmirin/api/internal/modules/donors/api"

const anonymousName = "Hamba Allah"

// seesRealDonor: hanya peran ini yang melihat nama/kontak asli donatur anonim.
func seesRealDonor(role string) bool {
	return role == "super_admin" || role == "ketua" || role == "bendahara"
}

// maskDonation menyamarkan donasi anonim untuk peran tanpa hak (serializer terpusat; dilakukan di server).
func maskDonation(role string, d api.Donation) api.Donation {
	if d.IsAnonymous && !seesRealDonor(role) {
		d.DonorName = anonymousName
		d.DonorId = nil
	}
	return d
}

// maskDonor menyamarkan donatur anonim: nama "Hamba Allah", kontak dikosongkan.
func maskDonor(role string, d api.Donor) api.Donor {
	if d.IsAnonymous && !seesRealDonor(role) {
		d.Name = anonymousName
		d.Phone, d.Email, d.Address, d.Notes = nil, nil, nil, nil
	}
	return d
}

func maskPlan(role string, p api.DonationPlan, donorAnonymous bool) api.DonationPlan {
	if donorAnonymous && !seesRealDonor(role) {
		n := anonymousName
		p.DonorName = &n
	}
	return p
}
