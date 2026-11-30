package a2uixadk

import (
	"context"
	"fmt"
	"slices"
	"sync"

	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/events"
	"github.com/cloudwego/eino/components/tool"
	"github.com/tmc/a2ui"
	"github.com/tmc/a2ui/a2uiadk"
	"github.com/tmc/a2ui/a2uischema"
	"github.com/vela-ssoc/ssoc-manager/agentic/a2uix/a2uixstate"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
)

const basicReplyExample = `[
  {"version":"` + a2ui.Version + `","createSurface":{"surfaceId":"reply_example","catalogId":"` + a2ui.BasicCatalogID + `"}},
  {"version":"` + a2ui.Version + `","updateComponents":{"surfaceId":"reply_example","components":[
    {"id":"root","component":"Card","child":"content"},
    {"id":"content","component":"Column","children":["title","answer","d1","next"]},
    {"id":"title","component":"Text","text":"**连接次数和在线设备数有什么区别？**"},
    {"id":"answer","component":"Text","text":"一台设备可以连接多次，所以连接记录的条数不等于现在在线的设备数。","variant":"caption"},
    {"id":"d1","component":"Divider"},
    {"id":"next_text","component":"Text","text":"看当前在线设备"},
    {"id":"next","component":"Button","variant":"borderless","child":"next_text","action":{"event":{"name":"show_online_agents","userMessage":"查看当前在线探针"}}}
  ]}}
]`

const basicClarificationExample = `[
  {"version":"` + a2ui.Version + `","createSurface":{"surfaceId":"clarify_example","catalogId":"` + a2ui.BasicCatalogID + `"}},
  {"version":"` + a2ui.Version + `","updateComponents":{"surfaceId":"clarify_example","components":[
    {"id":"root","component":"Card","child":"content"},
    {"id":"content","component":"Column","children":["question","hint","actions"]},
    {"id":"question","component":"Text","text":"**今天想看哪方面的设备情况？**"},
    {"id":"hint","component":"Text","variant":"caption","text":"点一个选项，我就按你的选择继续查。"},
    {"id":"actions","component":"Row","children":["now","trend"]},
    {"id":"now","component":"Button","weight":1,"variant":"primary","child":"now_label","action":{"event":{"name":"clarify_probe_view","userMessage":"查看哪些设备在线","context":{"查看内容":"探针当前在线状态"}}}},
    {"id":"now_label","component":"Text","text":"查看哪些设备在线"},
    {"id":"trend","component":"Button","weight":1,"child":"trend_label","action":{"event":{"name":"clarify_probe_view","userMessage":"查看近 7 天的设备连接记录","context":{"查看内容":"探针连接记录","时间范围":"近 7 天"}}}},
    {"id":"trend_label","component":"Text","text":"查看近 7 天的连接记录"}
  ]}}
]`

const sendJSONToolDescription = `向用户提交 A2UI v1.0 回答；本工具只展示结果，不查询数据或执行运维操作。
- a2ui_json 是包含消息数组的 JSON 字符串，不加 Markdown 围栏。每条消息只包含一个操作。
- 新回答使用新的 surfaceId。同一次调用先 createSurface（显式填写目录 ID），再 updateComponents（同一个 surfaceId，包含 id 为 root 的可见组件）；不要只创建空 Surface。
- 组件 ID 用字母开头，只用字母、数字和下划线，不用连字符；child 和 children 使用准确的组件 ID。
- 只用已选目录中定义的组件、字段和函数。更新已有 Surface 时沿用原目录和已知 ID，提交 updateComponents 或 updateDataModel，不重复 createSurface。deleteSurface 只关闭已有界面，不算交付回答。
- 问候、澄清或结果后的下一步优先用 Basic Card 和可点的 Button。按钮 child 引用独立 Text 标签，action.event.userMessage 用自然语言，context 带回继续查询所需的参数。多个快捷按钮不要作为 Column 的连续子项竖排；将它们分组成 Row，每行通常两个按钮，并用 weight=1 等宽排列，只有一个主操作时才使用 primary。用 ChoicePicker 或 TextField 收集输入时，值绑定到数据模型，另用 Button 的 action.event.context 引用同一绑定路径提交；选择或输入本身不会发送新消息。
- 需要分阶段展示时，首次提交可见的初始内容；后续用 updateComponents 按原 surfaceId 和组件 ID 更新，或用 updateDataModel 更新绑定值。不要重新 createSurface，也不要发送半截 JSON。
- 返回 surfaces 且无 error 表示提交成功，不要再用普通正文复述。收到可修正的 error 时，按错误修改后再提交，不要重发相同参数。

简洁问答卡片示例（传入 a2ui_json 的内容，替换示例 ID 和文案）：
` + basicReplyExample + `

用户说「看一下探针情况」时的单击选项示例（替换示例 ID，选项按本轮需求生成）：
` + basicClarificationExample

// JSONToClient 是 send_a2ui_json_to_client 的工具工厂。
//
// Store 由工厂共享，SSE 连接从 Session 取得，避免把画布发到别的 run。
type JSONToClient struct {
	mana  *a2uischema.SchemaManager
	store a2uixstate.Store
	mutex sync.Mutex
}

func NewJSONToClient(mana *a2uischema.SchemaManager, store a2uixstate.Store) *JSONToClient {
	return &JSONToClient{
		mana:  mana,
		store: store,
	}
}

func (jtc *JSONToClient) NewEinoTool(_ context.Context, btf einox.BaseToolFactory, sess einox.Session) ([]tool.BaseTool, error) {
	ci := &clientInstance{
		client:   jtc,
		sess:     sess,
		surfaces: make(map[string][]a2ui.AgentMessage),
		seeded:   make(map[string]bool),
	}

	return btf.Builder().
		Add(a2uiadk.ToolName, sendJSONToolDescription, ci.sendA2UIJSONToClient).
		Build()
}

type clientInstance struct {
	client   *JSONToClient
	sess     einox.Session
	surfaces map[string][]a2ui.AgentMessage
	seeded   map[string]bool
}

func (ci *clientInstance) sendA2UIJSONToClient(ctx context.Context, in SendJSONToClientInput) (*SendJSONToClientResult, error) {
	// 先解析成操作以便按 Surface 路由，不在这里选目录或校验组件属性。
	msgs, err := a2uischema.NewValidator(nil).ParseMessages(in.Bytes())
	if err != nil {
		return &SendJSONToClientResult{Error: err.Error()}, nil
	}

	ids := make([]string, 0)
	byID := make(map[string][]a2ui.AgentMessage)
	for _, msg := range msgs {
		id := ci.surfaceID(msg)
		if id == "" {
			return &SendJSONToClientResult{Error: "画布操作缺少 surfaceId 或不受支持"}, nil
		}
		if len(byID[id]) == 0 {
			ids = append(ids, id)
		}
		byID[id] = append(byID[id], msg)
	}
	if len(ids) == 0 {
		return &SendJSONToClientResult{Error: "没有画布操作"}, nil
	}

	// 工具可能并行执行，将读旧快照、保存和发送串起来，避免更新互相覆盖。
	ci.client.mutex.Lock()
	defer ci.client.mutex.Unlock()
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	if store := ci.client.store; store != nil {
		ci.surfaces, err = store.Load(ctx, ci.sess.ThreadID)
		if err != nil {
			return nil, err
		}
		if ci.surfaces == nil {
			ci.surfaces = make(map[string][]a2ui.AgentMessage)
		}
	}
	for _, id := range ids {
		if err = ci.emitSurface(ctx, id, byID[id]); err != nil {
			return nil, err
		}
	}

	return &SendJSONToClientResult{Surfaces: ids}, nil
}

func (ci *clientInstance) emitSurface(ctx context.Context, id string, msgs []a2ui.AgentMessage) error {
	ops := slices.Clone(ci.surfaces[id])
	snapshot := !ci.seeded[id]
	for _, msg := range msgs {
		if msg.CreateSurface != nil {
			ops = ops[:0]
			snapshot = true
		}
		if len(ops) == 0 && msg.CreateSurface == nil {
			return fmt.Errorf("a2uixadk: Surface %q 缺少创建操作", id)
		}
		ops = append(ops, msg)
	}
	deleted := ops[len(ops)-1].DeleteSurface != nil
	if store := ci.client.store; store != nil {
		var err error
		if deleted {
			err = store.Delete(ctx, ci.sess.ThreadID, id)
		} else {
			err = store.Save(ctx, ci.sess.ThreadID, id, ops)
		}
		if err != nil {
			return err
		}
	}

	var evt events.Event
	if snapshot {
		evt = events.NewActivitySnapshotEvent("a2ui-surface-"+id, "a2ui-surface", map[string]any{
			"a2ui_operations": ops,
		}).WithReplace(true)
	} else {
		patch := make([]events.JSONPatchOperation, len(msgs))
		for i, msg := range msgs {
			patch[i] = events.JSONPatchOperation{Op: "add", Path: "/a2ui_operations/-", Value: msg}
		}
		evt = events.NewActivityDeltaEvent("a2ui-surface-"+id, "a2ui-surface", patch)
	}
	if err := ci.sess.Emit.Emit(ctx, evt); err != nil {
		delete(ci.seeded, id)
		return err
	}
	if deleted {
		delete(ci.surfaces, id)
		delete(ci.seeded, id)
	} else {
		ci.surfaces[id] = ops
		ci.seeded[id] = true
	}
	return nil
}

func (ci *clientInstance) surfaceID(msg a2ui.AgentMessage) string {
	switch {
	case msg.CreateSurface != nil:
		return msg.CreateSurface.SurfaceID
	case msg.UpdateComponents != nil:
		return msg.UpdateComponents.SurfaceID
	case msg.UpdateDataModel != nil:
		return msg.UpdateDataModel.SurfaceID
	case msg.DeleteSurface != nil:
		return msg.DeleteSurface.SurfaceID
	default:
		return ""
	}
}

// SendJSONToClientInput 是工具入参。
type SendJSONToClientInput struct {
	A2UIJSON string `json:"a2ui_json" validate:"required" jsonschema:"required" jsonschema_description:"A2UI v1.0 消息的 JSON 字符串。新回答用消息数组同批提交 createSurface 和含 root 的 updateComponents。"`
}

func (s SendJSONToClientInput) Bytes() []byte {
	return []byte(s.A2UIJSON)
}

// SendJSONToClientResult 是工具出参。
//
// 只回句柄，不回内容：完整操作序列已经通过 AG-UI 发到客户端，
// 再塞回对话历史既浪费 token，也会诱发模型复述组件树。
type SendJSONToClientResult struct {
	Surfaces []string `json:"surfaces,omitempty"`
	Error    string   `json:"error,omitempty"`
}

// SetToolError 让参数校验失败也走 error 字段，模型可以自行修正后重试。
func (r *SendJSONToClientResult) SetToolError(message string) { r.Error = message }
