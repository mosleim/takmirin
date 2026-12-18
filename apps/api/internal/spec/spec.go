// Package spec meng-embed kontrak OpenAPI (salinan dari packages/openapi/openapi.yaml).
package spec

import (
	_ "embed"

	"github.com/getkin/kin-openapi/openapi3"
)

//go:embed openapi.yaml
var raw []byte

// Raw mengembalikan isi YAML mentah.
func Raw() []byte { return raw }

// Load mem-parse dan memvalidasi spec ter-embed.
func Load() (*openapi3.T, error) {
	loader := openapi3.NewLoader()
	doc, err := loader.LoadFromData(raw)
	if err != nil {
		return nil, err
	}
	if err := doc.Validate(loader.Context); err != nil {
		return nil, err
	}
	return doc, nil
}
