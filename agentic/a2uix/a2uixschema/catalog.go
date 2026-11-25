package a2uixschema

import "github.com/tmc/a2ui/a2uischema"

// CopilotKitCatalogConfig returns a [CatalogConfig] for the embedded copilotkit catalog.
func CopilotKitCatalogConfig() a2uischema.CatalogConfig {
	return a2uischema.CatalogConfig{
		Name:     "copilotkit-subset-catalog.json",
		Provider: CopilotKitCatalogProvider(),
	}
}
