package a2uixschema

import (
	"testing"

	"github.com/tmc/a2ui"
)

func TestPlaygroundTableSchema(t *testing.T) {
	mana, err := DefaultSchemaManager()
	if err != nil {
		t.Fatal(err)
	}

	caps := &a2ui.RendererCapabilities{
		V1: &a2ui.RendererCapabilitiesV1{
			SupportedCatalogIDs: []string{"https://copilotkit.ai/a2ui/catalogs/playground/v1"},
		},
	}
	catalog, err := mana.SelectedCatalog(caps, []string{"Table"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = catalog.RenderAsLLMInstructions(); err != nil {
		t.Fatal(err)
	}
}
