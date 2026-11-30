package a2uixschema

import "github.com/tmc/a2ui/a2uischema"

// NewSchemaManager constructs a schema manager.
func NewSchemaManager(acceptsInlineCatalogs bool, schemaModifiers ...a2uischema.SchemaModifier) (*a2uischema.SchemaManager, error) {
	catalogs := []a2uischema.CatalogConfig{a2uischema.BasicCatalogConfig(), CopilotKitCatalogConfig()}
	return a2uischema.NewSchemaManager(catalogs, acceptsInlineCatalogs, schemaModifiers...)
}

func DefaultSchemaManager() (*a2uischema.SchemaManager, error) { return NewSchemaManager(true) }
