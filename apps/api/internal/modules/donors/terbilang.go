package donors

import "strings"

var satuan = []string{"", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"}

var groupNames = []string{"", "ribu", "juta", "miliar", "triliun", "kuadriliun", "kuintiliun"}

// terbilang mengeja bilangan bulat tak negatif dalam bahasa Indonesia (huruf kecil), mis. 1500 -> "seribu lima ratus".
func terbilang(n int64) string {
	if n <= 0 {
		return "nol"
	}
	var groups []int
	for v := n; v > 0; v /= 1000 {
		groups = append(groups, int(v%1000))
	}
	var parts []string
	for i := len(groups) - 1; i >= 0; i-- {
		g := groups[i]
		if g == 0 {
			continue
		}
		if i == 1 && g == 1 {
			parts = append(parts, "seribu")
			continue
		}
		w := threeDigits(g)
		if groupNames[i] != "" {
			w += " " + groupNames[i]
		}
		parts = append(parts, w)
	}
	return strings.Join(parts, " ")
}

func threeDigits(g int) string {
	var parts []string
	if h := g / 100; h == 1 {
		parts = append(parts, "seratus")
	} else if h > 1 {
		parts = append(parts, satuan[h]+" ratus")
	}
	switch r := g % 100; {
	case r == 0:
	case r < 12:
		parts = append(parts, satuan[r])
	case r < 20:
		parts = append(parts, satuan[r-10]+" belas")
	default:
		w := satuan[r/10] + " puluh"
		if r%10 > 0 {
			w += " " + satuan[r%10]
		}
		parts = append(parts, w)
	}
	return strings.Join(parts, " ")
}
