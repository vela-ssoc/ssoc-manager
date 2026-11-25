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
	ct := a2uiadk.NewSendA2UIJSONToClientTool(nil)
	d := ct.Declaration()
	ci := &clientInstance{client: jtc, sess: sess, surfaces: make(map[string][]a2ui.AgentMessage)}

	return btf.Builder().
		Add(d.Name, d.Description, ci.sendA2UIJSONToClient).
		Build()
}

type clientInstance struct {
	client   *JSONToClient
	sess     einox.Session
	surfaces map[string][]a2ui.AgentMessage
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
	for _, msg := range msgs {
		if msg.CreateSurface != nil {
			ops = ops[:0]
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

	// 快照自带创建操作，前端不必先收到基线也能重建画布。
	content := map[string]any{"a2ui_operations": ops}
	evt := events.NewActivitySnapshotEvent("a2ui-surface-"+id, "a2ui-surface", content).WithReplace(true)
	if err := ci.sess.Emit.Emit(ctx, evt); err != nil {
		return err
	}
	if deleted {
		delete(ci.surfaces, id)
	} else {
		ci.surfaces[id] = ops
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
	A2UIJSON string `json:"a2ui_json" validate:"required" jsonschema:"required" jsonschema_description:"A2UI v1.0 消息：单个消息对象或消息数组。"`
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
