package a2uixschema

import (
	"context"
	"slices"
	"strings"

	"github.com/cloudwego/eino/components/tool"
	"github.com/tmc/a2ui"
	"github.com/tmc/a2ui/a2uischema"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
)

type CatalogTool struct {
	mana *a2uischema.SchemaManager
}

func NewCatalogTool(mana *a2uischema.SchemaManager) *CatalogTool {
	return &CatalogTool{mana: mana}
}

func (t *CatalogTool) NewEinoTool(_ context.Context, btf einox.BaseToolFactory, _ einox.Session) ([]tool.BaseTool, error) {
	const desc = `按需查询 A2UI 组件的 Schema。需要生成或更新 A2UI 画布时，先从可用组件清单中选出合适的组件，
再用所属目录的 catalog_id 和精确组件名查询定义。同一目录的多个组件可一次查询；不同目录请分开查询。
返回所选组件的目录 Schema、A2UI 消息 Schema 和通用类型，供构造消息使用。此工具不会创建或更新画布。`
	return btf.Builder().
		Add("get_a2ui_components_schema", desc, t.getA2UIComponentsSchema).
		Build()
}

func (t *CatalogTool) getA2UIComponentsSchema(_ context.Context, in A2UIComponentsSchemaInput) (*A2UIComponentsSchemaResult, error) {
	caps := &a2ui.RendererCapabilities{V1: &a2ui.RendererCapabilitiesV1{SupportedCatalogIDs: []string{in.CatalogID}}}
	catalog, err := t.mana.SelectedCatalog(caps, in.Components, nil)
	if err != nil {
		return nil, err
	}
	msg, err := catalog.RenderAsLLMInstructions()
	if err != nil {
		return nil, err
	}

	return &A2UIComponentsSchemaResult{Instruction: msg}, nil
}

func (t *CatalogTool) CatalogComponents() (A2UICatalogEntries, error) {
	cids := t.mana.SupportedCatalogIDs()
	items := make(A2UICatalogEntries, 0, len(cids))
	for _, cid := range cids {
		caps := &a2ui.RendererCapabilities{V1: &a2ui.RendererCapabilitiesV1{SupportedCatalogIDs: []string{cid}}}
		cl, err := t.mana.SelectedCatalog(caps, nil, nil)
		if err != nil {
			return nil, err
		}

		ents := t.catalogComponents(cl.CatalogSchema[a2uischema.CatalogComponentsKey])
		if len(ents) != 0 {
			items = append(items, A2UICatalogEntry{CatalogID: cid, Name: cl.Name, Components: ents})
		}
	}

	return items, nil
}

func (t *CatalogTool) catalogComponents(cpt any) []A2UIComponentEntry {
	cm, ok := cpt.(map[string]any)
	if !ok {
		return nil
	}

	ents := make([]A2UIComponentEntry, 0, len(cm))
	for k, v := range cm {
		fi, yes := v.(map[string]any)
		if !yes || k == "" {
			continue
		}
		desc, _ := fi["description"].(string)
		ents = append(ents, A2UIComponentEntry{Component: k, Description: desc})
	}

	return ents
}

type A2UIComponentsSchemaInput struct {
	CatalogID  string   `json:"catalog_id" validate:"required" jsonschema:"required"              jsonschema_description:"可用组件清单中该组件所属组的完整目录 ID，不是目录显示名。"`
	Components []string `json:"components" validate:"lte=100"  jsonschema:"required,maxItems=100" jsonschema_description:"同一目录下要查询的精确组件名列表，例如 Text BarChart。空列表不裁剪目录返回所有组件 schema；通常只传本次需要的组件。"`
}

type A2UIComponentsSchemaResult struct {
	Instruction string `json:"instruction" jsonschema:"required" jsonschema_description:"用于构造 A2UI 消息的 Schema 说明，包含消息格式、通用类型和所选组件定义。"`
}

type A2UICatalogEntry struct {
	CatalogID  string               `json:"catalog_id"`
	Name       string               `json:"name"` // 显示名，如 basic
	Components []A2UIComponentEntry `json:"components"`
}

type A2UIComponentEntry struct {
	Component   string `json:"component"`   // 精确匹配目录中的组件名，如 PieChart
	Description string `json:"description"` // 告诉模型什么时候选它
}

type A2UICatalogEntries []A2UICatalogEntry

// Prompt 只列出目录 ID、组件名和说明，具体 Schema 留给查询工具按需返回。
func (ents A2UICatalogEntries) Prompt() string {
	if len(ents) == 0 {
		return ""
	}

	var out strings.Builder
	out.WriteString("## 可用 A2UI 组件（按目录分组）\n")
	out.WriteString("每个组标题里的 catalog_id 对应该组下的所有组件；列表项开头是查询时使用的精确组件名。\n")
	for _, ent := range ents {
		out.WriteString("\n### catalog_id: " + ent.CatalogID + "\n")
		// 目录里的组件来自 map；排序副本让提示词稳定，又不改变调用方的数据。
		components := slices.Clone(ent.Components)
		slices.SortFunc(components, func(a, b A2UIComponentEntry) int {
			return strings.Compare(a.Component, b.Component)
		})
		for _, component := range components {
			out.WriteString("- " + component.Component)
			if desc := strings.TrimSpace(component.Description); desc != "" {
				out.WriteString("：" + desc)
			}
			out.WriteByte('\n')
		}
	}

	return strings.TrimSpace(out.String())
}
