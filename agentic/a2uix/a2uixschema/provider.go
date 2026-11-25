package a2uixschema

import "github.com/tmc/a2ui/a2uischema"

// CopilotKitCatalogProvider returns the embedded copilotkit catalog provider.
func CopilotKitCatalogProvider() a2uischema.CatalogProvider {
	return a2uischema.StaticCatalogProvider{Data: copilotkitSubsetCatalog}
}
