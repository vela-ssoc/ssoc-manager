package a2uixadk

import (
	"context"
	"slices"
	"strings"

	"github.com/cloudwego/eino/components/tool"
	"github.com/tmc/a2ui"
	"github.com/tmc/a2ui/a2uischema"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
)

type Catalog struct {
	mana *a2uischema.SchemaManager
}

func NewCatalog(mana *a2uischema.SchemaManager) *Catalog {
	return &Catalog{mana: mana}
}

func (cl *Catalog) NewEinoTool(_ context.Context, btf einox.BaseToolFactory, _ einox.Session) ([]tool.BaseTool, error) {
	const desc = `生成图表、表单、数据绑定或不熟悉的组件之前，查询本环境实际支持的 A2UI 定义。
从系统提供的清单复制完整 catalog_id 和精确组件名；同一目录只查本次需要的组件，不同目录分开查。
按返回的消息 Schema、属性和类型构造数据；不要根据组件名称猜字段。此工具只查询定义，不会向用户提交回答。`
	return btf.Builder().
		Add("get_a2ui_components_schema", desc, cl.getA2UIComponentsSchema).
		Build()
}

func (cl *Catalog) CatalogComponents() (CatalogComponentsEntries, error) {
	cids := cl.mana.SupportedCatalogIDs()
	items := make(CatalogComponentsEntries, 0, len(cids))
	for _, cid := range cids {
		caps := &a2ui.RendererCapabilities{V1: &a2ui.RendererCapabilitiesV1{SupportedCatalogIDs: []string{cid}}}
		sc, err := cl.mana.SelectedCatalog(caps, nil, nil)
		if err != nil {
			return nil, err
		}

		ents := cl.component(sc.CatalogSchema[a2uischema.CatalogComponentsKey])
		if len(ents) != 0 {
			items = append(items, CatalogComponentsEntry{CatalogID: cid, Name: sc.Name, Components: ents})
		}
	}

	return items, nil
}

func (*Catalog) component(cpt any) []CatalogComponentEntry {
	cm, ok := cpt.(map[string]any)
	if !ok {
		return nil
	}

	ents := make([]CatalogComponentEntry, 0, len(cm))
	for k, v := range cm {
		fi, yes := v.(map[string]any)
		if !yes || k == "" {
			continue
		}
		desc, _ := fi["description"].(string)
		ents = append(ents, CatalogComponentEntry{Component: k, Description: desc})
	}

	return ents
}

func (cl *Catalog) getA2UIComponentsSchema(_ context.Context, in CatalogComponentsSchemaInput) (*CatalogComponentsSchemaResult, error) {
	caps := &a2ui.RendererCapabilities{V1: &a2ui.RendererCapabilitiesV1{SupportedCatalogIDs: []string{in.CatalogID}}}
	sc, err := cl.mana.SelectedCatalog(caps, in.Components, nil)
	if err != nil {
		return nil, err
	}
	msg, err := sc.RenderAsLLMInstructions()
	if err != nil {
		return nil, err
	}

	return &CatalogComponentsSchemaResult{Instruction: msg}, nil
}

type CatalogComponentsSchemaInput struct {
	CatalogID  string   `json:"catalog_id" validate:"required" jsonschema:"required"              jsonschema_description:"可用组件清单中该组件所属组的完整目录 ID，不是目录显示名。"`
	Components []string `json:"components" validate:"lte=100"  jsonschema:"required,maxItems=100" jsonschema_description:"同一目录下本次需要的精确组件名。例如 Basic 的 Text 和 Column，或 Playground 的 BarChart；不要混查。空列表会返回整个目录。"`
}

type CatalogComponentsSchemaResult struct {
	Instruction string `json:"instruction"       jsonschema:"required" jsonschema_description:"用于构造 A2UI 消息的 Schema 说明，包含消息格式、通用类型和所选组件定义。"`
	Error       string `json:"error,omitempty"   jsonschema_description:"参数不合法时的说明；此时 instruction 为空。修正参数后重试。"`
	// Example     string `json:"example,omitempty"                       jsonschema_description:"所选场景的完整消息示例；只参考结构，不使用示例业务数据。"`
}

// SetToolError 让参数校验失败也走 error 字段，模型可以自行修正后重试。
func (r *CatalogComponentsSchemaResult) SetToolError(message string) { r.Error = message }

type CatalogComponentsEntry struct {
	CatalogID  string                  `json:"catalog_id"`
	Name       string                  `json:"name"` // 显示名，如 basic
	Components []CatalogComponentEntry `json:"components"`
}

type CatalogComponentEntry struct {
	Component   string `json:"component"`   // 精确匹配目录中的组件名，如 PieChart
	Description string `json:"description"` // 告诉模型什么时候选它
}

type CatalogComponentsEntries []CatalogComponentsEntry

// Prompt 只列出目录 ID、组件名和说明，具体 Schema 留给查询工具按需返回。
func (ents CatalogComponentsEntries) Prompt() string {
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
		slices.SortFunc(components, func(a, b CatalogComponentEntry) int {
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
